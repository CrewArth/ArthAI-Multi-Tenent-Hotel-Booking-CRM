import { normalizeRole } from '../../utils/roles.js';

const getTodayRange = () => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
};

const getScopeGuestHouseId = (userInfo) => {
  const role = normalizeRole(userInfo?.role);
  if (role === 'ADMIN' || role === 'HOTEL_ADMIN') {
    const gh = userInfo?.assignedGuestHouseId;
    return typeof gh === 'object' ? (gh?.guestHouseId || String(gh?._id || '')) : String(gh || '');
  }
  return null;
};

/**
 * Returns Gemini-compatible function declarations permitted for the current user's role.
 */
export const getToolDeclarationsForRole = (rawRole) => {
  const role = normalizeRole(rawRole);
  const isAdmin = role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'HOTEL_ADMIN';

  const userTools = [
    {
      name: 'get_my_bookings',
      description: 'Get the currently logged-in user own bookings, dates, and status.',
      parameters: { type: 'OBJECT', properties: {} },
    },
  ];

  if (!isAdmin) return userTools;

  return [
    {
      name: 'get_todays_bookings',
      description: 'Get today check-ins, check-outs, and active stays for the hotel.',
      parameters: {
        type: 'OBJECT',
        properties: {
          limit: { type: 'NUMBER', description: 'Max number of bookings to return (default 15)' },
        },
      },
    },
    {
      name: 'get_outstanding_users',
      description: 'Get guests/users who have unpaid or partially paid outstanding balances.',
      parameters: {
        type: 'OBJECT',
        properties: {
          limit: { type: 'NUMBER', description: 'Max number of outstanding records to return (default 15)' },
        },
      },
    },
    {
      name: 'get_occupancy_summary',
      description: 'Get room and bed availability and occupancy summary across guest houses.',
      parameters: { type: 'OBJECT', properties: {} },
    },
    {
      name: 'get_inventory_alerts',
      description: 'Get pending item requests and low-stock inventory items.',
      parameters: { type: 'OBJECT', properties: {} },
    },
  ];
};

/**
 * Executes a read-only, role-scoped tenant DB tool.
 */
export const executeLiveDataTool = async (toolName, args = {}, { tenantModels, userInfo }) => {
  const role = normalizeRole(userInfo?.role);
  const isAdmin = role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'HOTEL_ADMIN';
  const scopedGhId = getScopeGuestHouseId(userInfo);
  const limit = Math.min(25, Math.max(1, Number(args?.limit) || 15));

  if (toolName === 'get_my_bookings') {
    const { Booking } = tenantModels;
    const authUserId = userInfo?.userId || userInfo?.id || userInfo?._id;
    const bookings = await Booking.find({ userId: authUserId })
      .sort({ checkIn: -1 })
      .limit(10)
      .select('guestHouseId checkIn checkOut status totalAmount paidAmount createdAt')
      .lean();
    return { bookings };
  }

  if (!isAdmin) {
    return { error: 'Access denied: Administrative live data is restricted to staff.' };
  }

  if (toolName === 'get_todays_bookings') {
    const { Booking } = tenantModels;
    const { start, end } = getTodayRange();
    const filter = {
      status: { $nin: ['Cancelled', 'cancelled'] },
      $or: [
        { checkIn: { $gte: start, $lt: end } },
        { checkOut: { $gte: start, $lt: end } },
        { checkIn: { $lte: start }, checkOut: { $gte: end } },
      ],
      ...(scopedGhId ? { guestHouseId: scopedGhId } : {}),
    };

    const bookings = await Booking.find(filter)
      .populate('userId', 'firstName lastName email phoneNumber')
      .sort({ checkIn: 1 })
      .limit(limit)
      .lean();

    return {
      date: start.toISOString().slice(0, 10),
      count: bookings.length,
      bookings: bookings.map((b) => ({
        bookingId: String(b._id),
        guestName: b.userId ? `${b.userId.firstName || ''} ${b.userId.lastName || ''}`.trim() : 'Guest',
        guestEmail: b.userId?.email || null,
        guestHouseId: b.guestHouseId,
        checkIn: b.checkIn,
        checkOut: b.checkOut,
        status: b.status,
      })),
    };
  }

  if (toolName === 'get_outstanding_users') {
    const { Invoice, Booking } = tenantModels;
    const invoices = await Invoice.find({
      $or: [
        { outstandingAmount: { $gt: 0 } },
        { outstandingBalance: { $gt: 0 } },
      ],
    })
      .sort({ updatedAt: -1 })
      .limit(limit * 2)
      .lean();

    const bookingIds = invoices.map((inv) => inv.bookingId).filter(Boolean);
    const bookings = await Booking.find({
      _id: { $in: bookingIds },
      ...(scopedGhId ? { guestHouseId: scopedGhId } : {}),
    })
      .populate('userId', 'firstName lastName email phoneNumber')
      .lean();

    const bookingMap = new Map(bookings.map((b) => [String(b._id), b]));
    const outstanding = [];

    for (const inv of invoices) {
      const booking = bookingMap.get(String(inv.bookingId));
      if (!booking) continue;
      const balance = Number(inv.outstandingAmount ?? inv.outstandingBalance ?? 0);
      if (balance <= 0) continue;

      outstanding.push({
        bookingId: String(booking._id),
        guestHouseId: booking.guestHouseId,
        guestName: booking.userId ? `${booking.userId.firstName || ''} ${booking.userId.lastName || ''}`.trim() : 'Guest',
        email: booking.userId?.email || null,
        phone: booking.userId?.phoneNumber || null,
        totalAmount: inv.totalAmount ?? 0,
        paidAmount: inv.paidAmount ?? inv.amountPaid ?? 0,
        outstandingAmount: balance,
      });
      if (outstanding.length >= limit) break;
    }

    return { count: outstanding.length, outstanding };
  }

  if (toolName === 'get_occupancy_summary') {
    const { Room, Bed } = tenantModels;
    const roomFilter = { isActive: { $ne: false }, ...(scopedGhId ? { guestHouseId: scopedGhId } : {}) };
    const [totalRooms, availableRooms, totalBeds] = await Promise.all([
      Room.countDocuments(roomFilter),
      Room.countDocuments({ ...roomFilter, isAvailable: true }),
      Bed.countDocuments(scopedGhId ? { guestHouseId: scopedGhId } : {}),
    ]);
    return {
      totalRooms,
      availableRooms,
      occupiedOrUnavailableRooms: Math.max(0, totalRooms - availableRooms),
      totalBeds,
    };
  }

  if (toolName === 'get_inventory_alerts') {
    const { Inventory, ItemRequest } = tenantModels;
    const invFilter = scopedGhId ? { guestHouseId: scopedGhId } : {};
    const [lowStock, pendingRequests] = await Promise.all([
      Inventory.find({ ...invFilter, quantity: { $lte: 5 } }).limit(10).lean(),
      ItemRequest.find({ ...invFilter, status: 'pending' }).limit(10).lean(),
    ]);
    return {
      lowStockCount: lowStock.length,
      pendingRequestsCount: pendingRequests.length,
      lowStock,
      pendingRequests,
    };
  }

  return { error: `Unknown tool: ${toolName}` };
};
