import { sendEmail } from '../utils/emailService.js';
import { adminCreatedUserEmail } from '../utils/emailTemplates/adminCreatedUser.js';
import { logAction } from '../utils/auditLogger.js';
import { normalizeUser } from '../utils/roles.js';
import { isObjectId } from '../utils/isObjectId.js';
import { findCentralUserByEmail, syncCentralUser } from '../utils/centralUserDirectory.js';
import { assignedHotelId, buildAdminCredentialEmail, ensureHotelScopedCredentialIndex, normalizeCredentialUsername, resolveCredentialHotel } from '../utils/adminCredentials.js';
import { invalidateUserSession } from '../middlewares/auth.js';

const getGuestHouseFilter = async (user, GuestHouse) => {
  if ((user?.role === 'ADMIN' || user?.role === 'HOTEL_ADMIN') && user.assignedGuestHouseId) {
    const ghId = typeof user.assignedGuestHouseId === 'object'
      ? user.assignedGuestHouseId.guestHouseId
      : user.assignedGuestHouseId;
    if (ghId) {
      const isObjId = isObjectId(ghId);
      const gh = await GuestHouse.findOne({
        $or: [
          { guestHouseId: ghId },
          ...(isObjId ? [{ _id: ghId }] : []),
        ],
      }).select('_id').lean();
      if (gh) return { guestHouseId: gh._id };
    }
  }
  return {};
};

// Fetch Dashboard Summary (LIVE STATS)
export const getAdminSummary = async (req, res) => {
  try {
    const { User, GuestHouse, Booking } = req.tenantModels;
    const bookingQuery = await getGuestHouseFilter(req.user, GuestHouse);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const now = new Date();

    const todayQuery = {
      ...bookingQuery,
      $or: [
        { createdAt: { $gte: today } },
        { checkIn: { $lte: now }, checkOut: { $gte: today } },
      ],
    };

    // Independent indexed counts avoid loading and grouping every booking document.
    const [
      totalUsers,
      totalGuestHouses,
      totalBookings,
      approvedBookings,
      pendingBookings,
      cancelledBookings,
      rejectedBookings,
      todaysBookings,
    ] = await Promise.all([
      User.countDocuments({ role: 'ADMIN' }),
      GuestHouse.countDocuments(),
      Booking.countDocuments(bookingQuery),
      Booking.countDocuments({ ...bookingQuery, status: 'approved' }),
      Booking.countDocuments({ ...bookingQuery, status: 'pending' }),
      Booking.countDocuments({ ...bookingQuery, status: 'cancelled' }),
      Booking.countDocuments({ ...bookingQuery, status: 'rejected' }),
      Booking.countDocuments(todayQuery),
    ]);

    const occupancyRate =
      totalBookings > 0 ? ((approvedBookings / totalBookings) * 100).toFixed(2) : 0;

    const summary = {
      totalUsers,
      totalGuestHouses,
      totalBookings,
      approvedBookings,
      pendingBookings,
      cancelledBookings,
      rejectedBookings,
      todaysBookings,
      occupancyRate
    };

    res.json(summary);
  } catch (error) {
    console.error("Error in admin summary:", error);
    res.status(500).json({ error: "Server error while fetching dashboard stats" });
  }
};

const buildDateRange = (startDateParam, endDateParam, rangeParam) => {
  const endDate = endDateParam ? new Date(endDateParam) : new Date();
  if (Number.isNaN(endDate.getTime())) {
    throw new Error("Invalid endDate");
  }
  endDate.setHours(23, 59, 59, 999);

  let startDate;
  if (startDateParam) {
    startDate = new Date(startDateParam);
    if (Number.isNaN(startDate.getTime())) {
      throw new Error("Invalid startDate");
    }
  } else {
    const days = parseInt(rangeParam, 10) || 30;
    startDate = new Date(endDate);
    startDate.setDate(startDate.getDate() - (days - 1));
  }
  startDate.setHours(0, 0, 0, 0);

  return { startDate, endDate };
};

export const getBookingsPerDay = async (req, res) => {
  try {
    const { Booking, GuestHouse } = req.tenantModels;
    const { startDate, endDate } = buildDateRange(
      req.body.startDate,
      req.body.endDate,
      req.body.range
    );

    const matchStage = {
      ...await getGuestHouseFilter(req.user, GuestHouse),
      createdAt: { $gte: startDate, $lte: endDate },
    };

    if (req.body.status && req.body.status !== "all") {
      matchStage.status = req.body.status;
    }

    const bookingsPerDay = await Booking.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: {
            $dateToString: {
              format: "%Y-%m-%d",
              date: "$createdAt",
            },
          },
          totalBookings: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
      {
        $project: {
          _id: 0,
          date: "$_id",
          totalBookings: 1,
        },
      },
    ]);

    res.json({ range: { startDate, endDate }, data: bookingsPerDay });
  } catch (error) {
    console.error("Error fetching bookings per day:", error);
    res.status(400).json({ error: error.message || "Unable to fetch data" });
  }
};

export const getTopGuestHouses = async (req, res) => {
  try {
    const { Booking, GuestHouse } = req.tenantModels;
    const { startDate, endDate } = buildDateRange(
      req.body.startDate,
      req.body.endDate,
      req.body.range
    );

    const limit = Math.min(parseInt(req.body.limit, 10) || 5, 20);

    const matchStage = {
      ...await getGuestHouseFilter(req.user, GuestHouse),
      createdAt: { $gte: startDate, $lte: endDate },
    };

    if (req.body.status && req.body.status !== "all") {
      matchStage.status = req.body.status;
    }

    const topGuestHouses = await Booking.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: "$guestHouseId",
          bookingCount: { $sum: 1 },
        },
      },
      { $sort: { bookingCount: -1 } },
      { $limit: limit },
      {
        $lookup: {
          from: GuestHouse.collection.name,
          localField: "_id",
          foreignField: "_id",
          as: "guestHouse",
        },
      },
      { $unwind: "$guestHouse" },
      {
        $project: {
          guestHouseId: "$_id",
          guestHouseName: "$guestHouse.guestHouseName",
          bookingCount: 1,
          location: "$guestHouse.location",
        },
      },
    ]);

    res.json({
      range: { startDate, endDate },
      data: topGuestHouses,
    });
  } catch (error) {
    console.error("Error fetching top guest houses:", error);
    res.status(400).json({ error: error.message || "Unable to fetch data" });
  }
};

export const assignGuestHouse = async (req, res) => {
  try {
    const { User, GuestHouse } = req.tenantModels;
    const { id } = req.params;
    const { guestHouseId } = req.body;

    const user = await User.findById(id);
    if (!user) return res.status(404).json({ error: 'Admin not found' });
    if (user.role !== 'ADMIN' && user.role !== 'HOTEL_ADMIN') return res.status(400).json({ error: 'Guest house can only be assigned to ADMIN or HOTEL_ADMIN accounts' });
    if (req.user?.role === 'HOTEL_ADMIN') {
      const actorHotelId = typeof req.user.assignedGuestHouseId === 'object'
        ? req.user.assignedGuestHouseId?.guestHouseId
        : req.user.assignedGuestHouseId;
      if (user.role !== 'ADMIN' || !actorHotelId || String(user.assignedGuestHouseId) !== String(actorHotelId) || String(guestHouseId) !== String(actorHotelId)) {
        return res.status(403).json({ error: 'You can only manage admins assigned to your hotel.' });
      }
    }

    let guestHouse = null;
    if (guestHouseId) {
      const isObjId = isObjectId(guestHouseId);
      guestHouse = await GuestHouse.findOne({
        $or: [
          { guestHouseId: guestHouseId },
          ...(isObjId ? [{ _id: guestHouseId }] : []),
        ],
      });
      if (!guestHouse) return res.status(404).json({ error: 'Guest house not found' });
    }

    const assignedId = guestHouse ? guestHouse.guestHouseId : null;
    if (user.credentialUsername && !guestHouse) return res.status(400).json({ error: 'Credential accounts must remain assigned to a hotel.' });
    const previousAssignment = user.assignedGuestHouseId;
    const previousEmail = user.email;
    if (user.credentialUsername) {
      const nextEmail = buildAdminCredentialEmail(user.credentialUsername, guestHouse.guestHouseName);
      if (!nextEmail) return res.status(400).json({ error: 'Unable to generate a credential email for this hotel.' });
      const tenantConflict = await User.findOne({ email: nextEmail, _id: { $ne: user._id } });
      const centralConflict = await findCentralUserByEmail(nextEmail);
      if (tenantConflict || (centralConflict && (String(centralConflict.userId) !== String(user._id) || centralConflict.dbName !== req.tenantDb?.name))) return res.status(409).json({ error: 'This credential email is already in use.' });
      user.email = nextEmail;
    }
    user.assignedGuestHouseId = assignedId;
    await user.save();
    if (user.credentialUsername && user.email !== previousEmail) {
      try {
        await syncCentralUser({ user, dbName: req.tenantDb?.name });
      } catch (error) {
        user.email = previousEmail;
        user.assignedGuestHouseId = previousAssignment;
        await user.save();
        throw error;
      }
    }
    await invalidateUserSession(req.tenantDb?.name, user._id);

    await logAction({
      action: assignedId ? 'GUESTHOUSE_ASSIGNED' : 'GUESTHOUSE_UNASSIGNED',
      entityType: 'User',
      entityId: user._id,
      performedBy: req.user?.email || 'SuperAdmin',
      details: { assignedGuestHouseId: assignedId },
    }, req.tenantDb);

    const userObj = user.toObject();
    if (guestHouse) {
      userObj.assignedGuestHouseId = guestHouse;
    }

    res.json({ message: assignedId ? 'Guest house assigned' : 'Guest house unassigned', user: userObj });
  } catch (err) {
    console.error('Error assigning guest house:', err);
    if (err.code === 11000) return res.status(409).json({ error: 'This credential email is already in use.' });
    res.status(500).json({ error: 'Server error while assigning guest house' });
  }
};

export const getMe = async (req, res) => {
  try {
    const { User, GuestHouse } = req.tenantModels;
    const user = await User.findById(req.user._id).lean();
    if (!user) return res.status(404).json({ error: 'User not found' });

    if (user.assignedGuestHouseId) {
      const isObjId = isObjectId(user.assignedGuestHouseId);
      const guestHouse = await GuestHouse.findOne({
        $or: [
          { guestHouseId: user.assignedGuestHouseId },
          ...(isObjId ? [{ _id: user.assignedGuestHouseId }] : []),
        ],
      }).lean();
      user.assignedGuestHouseId = guestHouse;
    }

    res.json({ user });
  } catch (err) {
    console.error('Error fetching current user:', err);
    res.status(500).json({ error: 'Server error' });
  }
};

export const listUsers = async (req, res) => {
  try {
    const { User, GuestHouse } = req.tenantModels;
    const page = Math.max(parseInt(req.body.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.body.limit, 10) || 10, 1), 1000);
    const skip = (page - 1) * limit;

    const isHotelAdmin = req.user?.role === 'HOTEL_ADMIN';
    let queryFilter = { role: { $in: ["ADMIN", "HOTEL_ADMIN"] } };

    if (isHotelAdmin) {
      const assignedId = typeof req.user.assignedGuestHouseId === 'object'
        ? req.user.assignedGuestHouseId.guestHouseId
        : req.user.assignedGuestHouseId;
      queryFilter = {
        role: "ADMIN",
        assignedGuestHouseId: assignedId,
      };
    }

    let [users, totalUsers] = await Promise.all([
      User.find(
        queryFilter,
        "firstName lastName email credentialUsername phone address role isActive createdAt assignedGuestHouseId allowedWidgets allowedReports eSignatureUrl"
      )
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(queryFilter),
    ]);

    const guestHouseIds = [...new Set(users.map(u => u.assignedGuestHouseId).filter(Boolean))];
    const guestHouses = guestHouseIds.length > 0
      ? await GuestHouse.find({ guestHouseId: { $in: guestHouseIds } })
        .select('_id guestHouseId guestHouseName location maintenance')
        .lean()
      : [];
    const guestHouseMap = {};
    guestHouses.forEach(gh => guestHouseMap[gh.guestHouseId] = gh);

    users = users.map(user => ({
      ...user,
      assignedGuestHouseId: guestHouseMap[user.assignedGuestHouseId] || user.assignedGuestHouseId
    }));

    const totalPages = Math.ceil(totalUsers / limit);

    return res.json({
      users,
      totalUsers,
      totalPages,
      currentPage: page,
    });
  } catch (err) {
    console.error("listUsers error:", err);
    return res.status(500).json({ error: "Server error while fetching users" });
  }
};

export const prepareAdminCreation = async (req, res, next) => {
  try {
    const { User, GuestHouse } = req.tenantModels;
    const { firstName, lastName, phone, password, role } = req.body;
    const credentialUsername = normalizeCredentialUsername(req.body?.credentialUsername);

    if (!firstName || !lastName || !credentialUsername || !phone || !password) {
      return res.status(400).json({ 
        error: "First name, last name, credential username, phone, and password are required."
      });
    }

    if (String(password).length < 6) {
      return res.status(400).json({
        error: "Password must be at least 6 characters long.",
      });
    }

    const isHotelAdmin = req.user?.role === 'HOTEL_ADMIN';
    const actorHotelId = assignedHotelId(req.user);
    const hotel = await resolveCredentialHotel(GuestHouse, isHotelAdmin ? actorHotelId : req.body?.guestHouseId);
    if (!hotel) return res.status(400).json({ error: 'Select a valid hotel for the admin account.' });
    const generatedEmail = buildAdminCredentialEmail(credentialUsername, hotel.guestHouseName);
    if (!generatedEmail) return res.status(400).json({ error: 'Username must be 3–32 lowercase letters or numbers and start with a letter.' });

    await ensureHotelScopedCredentialIndex(User);
    const existingUser = await User.findOne({ 
      $or: [
        { credentialUsername, assignedGuestHouseId: hotel.guestHouseId },
        { email: generatedEmail },
        { phone: String(phone).trim() },
      ]
    });

    if (existingUser) {
      if (existingUser.credentialUsername === credentialUsername && existingUser.assignedGuestHouseId === hotel.guestHouseId) {
        return res.status(409).json({ error: 'This credential username is already taken for this hotel.' });
      }
      if (existingUser.email === generatedEmail) return res.status(409).json({ error: 'This credential email is already in use.' });
      if (existingUser.phone === String(phone).trim()) {
        return res.status(409).json({
          error: "User with this phone number already exists." 
        });
      }
    }
    if (await findCentralUserByEmail(generatedEmail)) return res.status(409).json({ error: 'This credential email is already in use.' });

    let targetRole = role === "HOTEL_ADMIN" ? "HOTEL_ADMIN" : "ADMIN";
    if (isHotelAdmin) targetRole = "ADMIN";

    req.adminCreation = { hotel, credentialUsername, generatedEmail, targetRole };
    next();
  } catch (error) {
    console.error('Error validating admin creation:', error);
    return res.status(500).json({ error: 'Server error while validating admin account.' });
  }
};

export const createUserByAdmin = async (req, res) => {
  try {
    const { User } = req.tenantModels;
    const { firstName, lastName, phone, address, password } = req.body;
    const { hotel, credentialUsername, generatedEmail, targetRole } = req.adminCreation;
    const eSignatureUrl = req.eSignatureUrl || null;

    const newUser = new User({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: generatedEmail,
      credentialUsername,
      phone: String(phone).trim(),
      address: address ? address.trim() : "",
      password,
      role: targetRole,
      assignedGuestHouseId: hotel.guestHouseId,
      isActive: true,
      eSignatureUrl,
    });

    await newUser.save();
    try {
      await syncCentralUser({ user: newUser, dbName: req.tenantDb?.name, tenantId: req.tenantDb?.name });
    } catch (error) {
      await User.deleteOne({ _id: newUser._id });
      throw error;
    }

    const performerEmail = req.user?.email || "Admin";

    res.status(201).json({
      message: "Admin account created successfully.",
      user: {
        ...normalizeUser(newUser.toObject()),
      },
    });

    sendEmail({
      to: newUser.email,
      subject: "Your Rishabh Guest House Account Has Been Created",
      html: adminCreatedUserEmail(newUser),
    }).catch(err => {
      console.error("Email send error for admin-created user:", err);
    });

    logAction({
      action: "USER_REGISTERED",
      entityType: "User",
      entityId: newUser._id,
      performedBy: performerEmail,
      details: {
        name: `${newUser.firstName} ${newUser.lastName}`.trim(),
        email: newUser.email,
        phone: newUser.phone,
        createdByAdmin: true,
      },
    }, req.tenantDb).catch(err => {
      console.error("❌ Audit log error:", err);
    });
  } catch (error) {
    console.error("Error creating user by admin:", error);
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern)[0];
      return res.status(400).json({
        error: `User with this ${field} already exists.`
      });
    }
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map(err => err.message);
      return res.status(400).json({
        error: messages.join(", ")
      });
    }

    return res.status(500).json({
      error: "Server error while creating user."
    });
  }
};

export const updateUserWidgets = async (req, res) => {
  try {
    const { User } = req.tenantModels;
    const { id } = req.params;
    const { allowedWidgets } = req.body;

    if (allowedWidgets !== null && !Array.isArray(allowedWidgets)) {
      return res.status(400).json({ error: "allowedWidgets must be an array of widget IDs or null" });
    }

    const user = await User.findById(id);
    if (!user) return res.status(404).json({ error: "User not found" });

    user.allowedWidgets = allowedWidgets;
    await user.save();

    await logAction({
      action: "USER_WIDGETS_UPDATED",
      entityType: "User",
      entityId: user._id,
      performedBy: req.user?.email || "SuperAdmin",
      details: { allowedWidgets },
    }, req.tenantDb);

    res.json({
      message: "Widget permissions updated successfully",
      user: normalizeUser(user.toObject()),
    });
  } catch (err) {
    console.error("Error updating user widgets:", err);
    res.status(500).json({ error: "Server error while updating widget permissions" });
  }
};

export const listRegularUsers = async (req, res) => {
  try {
    const { User } = req.tenantModels;
    const page = Math.max(parseInt(req.body.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.body.limit, 10) || 10, 1), 1000);
    const skip = (page - 1) * limit;
    const search = req.body.search ? String(req.body.search).trim() : '';

    const queryFilter = { role: 'USER' };

    if (search) {
      const searchRegex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      queryFilter.$or = [
        { firstName: searchRegex },
        { lastName: searchRegex },
        { email: searchRegex },
        { phone: searchRegex },
        { identityNumber: searchRegex },
      ];
    }

    const [users, totalUsers] = await Promise.all([
      User.find(queryFilter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(queryFilter),
    ]);
    const totalPages = Math.ceil(totalUsers / limit) || 1;

    return res.json({
      users,
      totalUsers,
      totalPages,
      currentPage: page,
    });
  } catch (err) {
    console.error("listRegularUsers error:", err);
    return res.status(500).json({ error: "Server error while fetching regular users" });
  }
};

