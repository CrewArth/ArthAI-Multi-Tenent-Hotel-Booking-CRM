import mongoose from "mongoose";
import DefaultUser from "../models/User.js";
import { generateBookingId, decodeBookingMedia } from "../utils/generateId.js";
import { logAction } from "../utils/auditLogger.js";
import { sendEmail } from '../utils/emailService.js';
import { sendBookingWhatsApp, sendCancelWhatsApp } from '../utils/whatsappService.js';
import { bookingRequest } from "../utils/emailTemplates/bookingRequest.js";
import { bookingStatusUpdate } from "../utils/emailTemplates/bookingStatusUpdate.js";
import { upsertNormalUser } from "../utils/upsertNormalUser.js";
import { isObjectId } from "../utils/isObjectId.js";
import { acquireLock, releaseLock } from "../utils/redisLock.js";
import { getCache, setCache, deletePatternCache } from "../config/redis.js";

const parseFamilyMembers = (familyMembers) => {
  if (!familyMembers) return [];

  const parsedFamilyMembers = typeof familyMembers === "string"
    ? JSON.parse(familyMembers)
    : familyMembers;

  if (!Array.isArray(parsedFamilyMembers)) {
    throw new Error("Family details must be a list");
  }

  return parsedFamilyMembers
    .filter((member) => member?.name || member?.relation || member?.age)
    .map((member) => ({
      name: String(member.name || "").trim(),
      relation: String(member.relation || "").trim(),
      age: member.age === "" || member.age == null ? undefined : Number(member.age),
    }));
};

const getNotificationConfig = async (tenantModels, guestHouse) => {
  const { Configuration } = tenantModels || {};
  if (!Configuration || !guestHouse?._id) {
    return {
      sendEmail: guestHouse?.sendEmail !== false,
      sendWhatsapp: Boolean(guestHouse?.sendWhatsapp),
    };
  }

  try {
    const config = await Configuration.findOne({
      $or: [{ guestHouseId: guestHouse._id }, { guestHouseId: null }],
    }).lean();

    return {
      sendEmail: config ? config.sendEmail !== false : (guestHouse.sendEmail !== false),
      sendWhatsapp: config ? Boolean(config.sendWhatsapp) : Boolean(guestHouse.sendWhatsapp),
    };
  } catch (err) {
    console.error('Error fetching notification config:', err);
    return {
      sendEmail: guestHouse?.sendEmail !== false,
      sendWhatsapp: Boolean(guestHouse?.sendWhatsapp),
    };
  }
};

const parseRoomIds = (body) => {
  const rawIds = body.roomIds ?? body['roomIds[]'];
  let ids = Array.isArray(rawIds) ? rawIds : rawIds;

  if (typeof ids === 'string') {
    try {
      const parsed = JSON.parse(ids);
      ids = Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      ids = ids.split(',').map((item) => item.trim()).filter(Boolean);
    }
  }

  if (Array.isArray(ids) && ids.length > 0) {
    return [...new Set(ids.map(String).filter(Boolean))];
  }
  if (body.roomId) {
    return [String(body.roomId)];
  }
  return [];
};

const getBookingRoomIdStrings = (booking) => {
  if (booking.roomIds?.length) {
    return booking.roomIds.map((room) =>
      (typeof room === "object" && room?._id ? room._id : room).toString()
    );
  }
  return [];
};

const parseBedIds = (body = {}) => {
  const cleanId = (val) => {
    const s = String(val || "").trim();
    return s && s !== "null" && s !== "undefined" ? s : null;
  };

  let raw = [];
  if (Array.isArray(body.bedIds)) {
    raw = body.bedIds;
  } else if (typeof body.bedIds === "string" && body.bedIds.trim()) {
    try {
      const parsed = JSON.parse(body.bedIds);
      raw = Array.isArray(parsed) ? parsed : [body.bedIds];
    } catch {
      raw = [body.bedIds];
    }
  } else if (body.bedId) {
    raw = [body.bedId];
  }

  return [...new Set(raw.map(cleanId).filter(Boolean))];
};

const getBookingBedIdStrings = (booking) => {
  const ids = [];
  if (Array.isArray(booking?.bedIds) && booking.bedIds.length > 0) {
    booking.bedIds.forEach((b) => {
      const id = typeof b === "object" && b?._id ? b._id : b;
      if (id) ids.push(String(id));
    });
  }
  if (booking?.bedId) {
    const id = typeof booking.bedId === "object" && booking.bedId?._id ? booking.bedId._id : booking.bedId;
    if (id) ids.push(String(id));
  }
  return [...new Set(ids)];
};

const formatBookingRoomsLabel = (booking) => {
  const rooms = Array.isArray(booking.roomIds) ? booking.roomIds : [];
  return rooms
    .map((room) => (typeof room === "object" && room?.roomNumber ? `Room ${room.roomNumber}` : ""))
    .filter(Boolean)
    .join(", ");
};

const formatBookingBedsLabel = (booking) => {
  const bedList = Array.isArray(booking?.bedIds) && booking.bedIds.length > 0
    ? booking.bedIds
    : (booking?.bedId ? [booking.bedId] : []);
  return bedList
    .map((b) => (typeof b === "object" && b?.bedNumber ? `Bed ${b.bedNumber}${b.bedType ? ` (${b.bedType})` : ""}` : ""))
    .filter(Boolean)
    .join(", ");
};

const checkRoomAvailability = async ({ Booking, roomIds, bedId, bedIds = [], checkInDate, checkOutDate, excludeId }) => {
  const selectedBedIds = Array.isArray(bedIds) && bedIds.length > 0
    ? bedIds
    : (bedId ? [bedId] : []);

  if (selectedBedIds.length > 0) {
    const query = {
      $or: [
        { bedIds: { $in: selectedBedIds } },
        { bedId: { $in: selectedBedIds } },
      ],
      status: { $in: ["approved", "confirmed", "checked-in"] },
      checkIn: { $lt: checkOutDate },
      checkOut: { $gt: checkInDate },
    };
    if (excludeId) query._id = { $ne: excludeId };
    const overlap = await Booking.findOne(query);
    if (overlap) {
      return { conflict: true, message: "One or more selected beds are already booked for the selected dates" };
    }
    return { conflict: false };
  }

  for (const roomId of roomIds) {
    const query = {
      status: { $in: ["approved", "confirmed", "checked-in"] },
      $and: [
        { $or: [{ bedId: null }, { bedId: { $exists: false } }] },
        { $or: [{ bedIds: { $size: 0 } }, { bedIds: { $exists: false } }] },
      ],
      checkIn: { $lt: checkOutDate },
      checkOut: { $gt: checkInDate },
      roomIds: roomId,
    };
    if (excludeId) query._id = { $ne: excludeId };
    const overlap = await Booking.findOne(query);
    if (overlap) {
      return { conflict: true, message: "One or more selected rooms are already booked for the selected dates" };
    }
  }

  return { conflict: false };
};

export const createAdminBooking = async (req, res) => {
  try {
    const { Booking, GuestHouse, Room, Bed } = req.tenantModels;
    const {
      guestHouseId, bedId, checkIn, checkOut,
      fullName: rawFullName, firstName, lastName, email, phone, address, dateOfBirth, gender, nationality,
      identityType, identityNumber, emergencyContactName, emergencyContactPhone, specialRequests,
    } = req.body;

    const fullName = (rawFullName || `${firstName || ''} ${lastName || ''}`).trim();

    const roomIds = parseRoomIds(req.body);
    const primaryRoomId = roomIds[0] || req.body.roomId;
    const selectedBedIds = parseBedIds(req.body);
    const selectedBedId = selectedBedIds[0] || null;

    if (!guestHouseId || roomIds.length === 0 || !checkIn || !checkOut || !fullName || !email || !phone || !address || !identityType) {
      return res.status(400).json({ message: "Booking, guest, and identity details are required" });
    }

    const checkInDate = new Date(checkIn);
    const checkOutDate = new Date(checkOut);
    if (Number.isNaN(checkInDate.getTime()) || Number.isNaN(checkOutDate.getTime()) || checkOutDate <= checkInDate) {
      return res.status(400).json({ message: "Check-out must be after check-in" });
    }

    const resourceId = selectedBedId ? `bed:${selectedBedId}` : `room:${primaryRoomId}`;
    const dbName = req.tenantDb?.name || 'default';
    const lockKey = `tenant:${dbName}:lock:booking:${resourceId}:${checkIn}_${checkOut}`;
    const lockToken = await acquireLock(lockKey, 10000);

    if (!lockToken) {
      return res.status(409).json({ message: "Another booking transaction for this room/bed is currently processing. Please try again." });
    }

    try {
      const familyMembers = parseFamilyMembers(req.body.familyMembers);
      if (familyMembers.some((member) => !member.name || !member.relation || (member.age !== undefined && Number.isNaN(member.age)))) {
        return res.status(400).json({ message: "Each family member needs a name, relation, and valid age" });
      }

      const familyMemberImageUrls = req.familyMemberImageUrls || {};
      const familyMembersWithImages = familyMembers.map((member, i) => ({
        ...member,
        ...(familyMemberImageUrls[i] ? { verificationImage: familyMemberImageUrls[i] } : {}),
      }));

      const isObjId = isObjectId(guestHouseId);
      const [guestHouse, rooms, selectedBeds, overlapResult] = await Promise.all([
        GuestHouse.findOne({
          $or: [
            { guestHouseId },
            ...(isObjId ? [{ _id: guestHouseId }] : []),
          ],
        }),
        Room.find({ _id: { $in: roomIds } }),
        selectedBedIds.length > 0 ? Bed.find({ _id: { $in: selectedBedIds } }) : Promise.resolve([]),
        checkRoomAvailability({ Booking, roomIds, bedIds: selectedBedIds, checkInDate, checkOutDate }),
      ]);
      const bed = selectedBeds[0] || null;

    if (!guestHouse) {
      return res.status(404).json({ message: "Selected guest house was not found" });
    }

    if (rooms.length !== roomIds.length) {
      return res.status(404).json({ message: "One or more selected rooms were not found" });
    }

    const invalidRoom = rooms.find((room) => {
      const roomGhId = String(room.guestHouseId || '');
      const targetGhId = String(guestHouse.guestHouseId || '');
      const targetObjId = String(guestHouse._id || '');
      return roomGhId !== targetGhId && roomGhId !== targetObjId;
    });
    if (invalidRoom) {
      return res.status(400).json({ message: "All selected rooms must belong to the chosen guest house" });
    }

    if (selectedBedIds.length > 0 && selectedBeds.length !== selectedBedIds.length) {
      return res.status(404).json({ message: "One or more selected beds were not found" });
    }

    if (selectedBeds.length > 0) {
      const roomIdSet = new Set(roomIds.map((r) => String(r)));
      const invalidBed = selectedBeds.find((b) => !roomIdSet.has(String(b.roomId || '')));
      if (invalidBed) {
        return res.status(400).json({ message: "All selected beds must belong to the selected room(s)" });
      }
    }

    if (overlapResult.conflict) {
      return res.status(409).json({ message: overlapResult.message });
    }

    const guestUser = await upsertNormalUser({
      fullName, email, phone, address,
      dateOfBirth: dateOfBirth || null,
      gender: gender || null,
      nationality, identityType, identityNumber,
      emergencyContactName, emergencyContactPhone,
      guestHouseId: guestHouse._id,
    }, req.tenantDb);

    const initialGuests = [
      {
        role: "PRIMARY",
        name: fullName,
        relation: "",
        document: req.verificationImageUrl ? {
          label: identityType || "Identity Document",
          url: req.verificationImageUrl,
          uploadedVia: "manual",
          uploadedAt: new Date(),
        } : undefined,
      },
      ...familyMembersWithImages.map((m) => ({
        role: "FAMILY_MEMBER",
        name: m.name,
        relation: m.relation || "",
        age: m.age,
        document: m.verificationImage ? {
          label: "Family Verification Document",
          url: m.verificationImage,
          uploadedVia: "manual",
          uploadedAt: new Date(),
        } : undefined,
      })),
    ];

    const generatedBookingId = await generateBookingId(req.tenantDb);

    const requestedStatus = String(req.body.status || '').trim().toLowerCase();
    const resolvedStatus = ['pending', 'approved', 'cancelled'].includes(requestedStatus)
      ? requestedStatus
      : 'approved';

    const booking = await Booking.create({
      bookingId: generatedBookingId,
      userId: guestUser._id,
      guestHouseId: guestHouse._id,
      roomIds,
      bedId: selectedBedId,
      bedIds: selectedBedIds,
      checkIn: checkInDate,
      checkOut: checkOutDate,
      status: resolvedStatus,
      verificationImage: req.verificationImageUrl || req.body.verificationImage || null,
      familyMembers: familyMembersWithImages,
      guests: initialGuests,
      specialRequests: specialRequests?.trim(),
      createdBy: req.user?._id,
    });

    const { sendEmail: shouldSendEmail, sendWhatsapp: shouldSendWhatsapp } = await getNotificationConfig(req.tenantModels, guestHouse);

    if (shouldSendEmail) {
      const bookingForEmail = {
        ...(typeof booking.toObject === 'function' ? booking.toObject() : booking),
        roomIds: rooms,
        bedIds: selectedBeds,
        bedId: bed || booking.bedId,
      };
      sendEmail({
        to: email,
        subject: "Room Booked Successfully",
        html: bookingRequest(
          { email, firstName: fullName.split(' ')[0] || fullName, lastName: fullName.split(' ').slice(1).join(' ') || '' },
          bookingForEmail,
          guestHouse
        ),
      }).catch((error) => console.error("Email send error:", error));
    }

    if (shouldSendWhatsapp) {
      sendBookingWhatsApp({
        to: phone,
        guestHouseName: guestHouse.guestHouseName,
        checkIn: booking.checkIn,
        checkOut: booking.checkOut,
        roomNumber: rooms.map(r => `Room ${r.roomNumber}`).join(", "),
      }).catch((error) => console.error("WhatsApp send error:", error));
    }

      await deletePatternCache(`tenant:${dbName}:*`);

      return res.status(201).json({ message: "Room booked successfully", booking });
    } finally {
      await releaseLock(lockKey, lockToken);
    }
  } catch (error) {
    console.error("Error creating admin booking:", error);
    return res.status(500).json({ message: error.message || "Server error creating booking" });
  }
};

export const createBooking = async (req, res) => {
  try {
    const { Booking, User, GuestHouse } = req.tenantModels;
    const { guestHouseId, roomId, bedId, checkIn, checkOut } = req.body;
    const userId = req.user?._id || req.body.userId;
    const roomIds = parseRoomIds(req.body);
    const primaryRoomId = roomIds[0] || roomId;
    const selectedBedId = bedId && String(bedId).trim() !== '' && String(bedId).trim() !== 'null' && String(bedId).trim() !== 'undefined' ? bedId : null;

    if (!guestHouseId || roomIds.length === 0 || !checkIn || !checkOut) {
      return res.status(400).json({ message: "All fields are required" });
    }

    if (roomIds.length > 1 && selectedBedId) {
      return res.status(400).json({ message: "Bed selection is only available when booking a single room" });
    }

    const resourceId = selectedBedId ? `bed:${selectedBedId}` : `room:${primaryRoomId}`;
    const dbName = req.tenantDb?.name || 'default';
    const lockKey = `tenant:${dbName}:lock:booking:${resourceId}:${checkIn}_${checkOut}`;
    const lockToken = await acquireLock(lockKey, 10000);

    if (!lockToken) {
      return res.status(409).json({ message: "Another booking transaction for this room/bed is currently processing. Please try again." });
    }

    try {
      const isObjectIdGH = isObjectId(guestHouseId);
    const [user, guestHouse, overlap] = await Promise.all([
      User.findById(userId),
      GuestHouse.findOne({
        $or: [
          { guestHouseId },
          ...(isObjectIdGH ? [{ _id: guestHouseId }] : []),
        ],
      }),
      Booking.findOne({
        bedId: selectedBedId,
        status: "approved",
        $or: [
          { checkIn: { $lte: new Date(checkOut) }, checkOut: { $gte: new Date(checkIn) } },
        ],
      })
    ]);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (!guestHouse) {
      return res.status(404).json({ message: "Guest house not found" });
    }

    if (overlap) {
      return res.status(400).json({ message: "This bed is already booked for the selected dates" });
    }

    const generatedBookingId = await generateBookingId(req.tenantDb);

    const newBooking = new Booking({
      bookingId: generatedBookingId,
      userId,
      guestHouseId: guestHouse._id,
      roomIds,
      bedId: selectedBedId,
      checkIn,
      checkOut,
      specialRequests: req.body.specialRequests,
    });

    await newBooking.save();

    res.status(201).json({ message: "Booking request submitted", newBooking });

    const { sendEmail: shouldSendEmail, sendWhatsapp: shouldSendWhatsapp } = await getNotificationConfig(req.tenantModels, guestHouse);

    if (shouldSendEmail || shouldSendWhatsapp) {
      const [bookedRooms, bookedBed] = await Promise.all([
        roomIds.length
          ? Room.find({ _id: { $in: roomIds } }).select('roomNumber roomType').lean()
          : Promise.resolve([]),
        selectedBedId
          ? Bed.findById(selectedBedId).select('bedNumber bedType').lean()
          : Promise.resolve(null),
      ]);

      if (shouldSendEmail) {
        const bookingForEmail = {
          ...(typeof newBooking.toObject === 'function' ? newBooking.toObject() : newBooking),
          roomIds: bookedRooms,
          bedId: bookedBed || newBooking.bedId,
        };
        sendEmail({
          to: user.email || req.body.email,
          subject: "Room Booked Successfully",
          html: bookingRequest(user, bookingForEmail, guestHouse),
        }).catch(err => console.error("Email send error:", err));
      }

      if (shouldSendWhatsapp) {
        const roomLabel = bookedRooms.map((r) => (r?.roomNumber ? `Room ${r.roomNumber}` : '')).filter(Boolean).join(', ')
          || "Pending assignment";
        sendBookingWhatsApp({
          to: req.body.phone || user.phone,
          guestHouseName: guestHouse.guestHouseName,
          checkIn: newBooking.checkIn,
          checkOut: newBooking.checkOut,
          roomNumber: roomLabel,
        }).catch(err => console.error("WhatsApp send error:", err));
      }
    }

    logAction({
      action: "BOOKING_CREATED",
      entityType: "Booking",
      entityId: newBooking._id,
      performedBy: req.user?.email || "User",
      details: { guestHouseId, roomId, bedId, checkIn, checkOut },
    }, req.tenantDb).catch(err => console.error("Audit log error:", err));

    await deletePatternCache(`tenant:${dbName}:*`);
  } finally {
    await releaseLock(lockKey, lockToken);
  }
  } catch (error) {
    console.error("Error creating booking:", error);
    res.status(500).json({ message: "Server error creating booking" });
  }
};

export const getAllBookings = async (req, res) => {
  try {
    const { Booking, GuestHouse } = req.tenantModels;
    const { startDate, endDate, guestHouseId, status } = req.body;
    const page  = Math.max(1, parseInt(req.body.page)  || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.body.limit) || 10));
    const skip  = (page - 1) * limit;

    const query = {};
    const user = req.user;

    // Scope for HOTEL_ADMIN or ADMIN with assignedGuestHouseId
    if ((user?.role === 'ADMIN' || user?.role === 'HOTEL_ADMIN') && user.assignedGuestHouseId) {
      const ghId = typeof user.assignedGuestHouseId === 'object'
        ? user.assignedGuestHouseId.guestHouseId
        : user.assignedGuestHouseId;
      if (ghId) {
        const isObjId = isObjectId(ghId);
        const gh = await GuestHouse.findOne({
          $or: [
            { guestHouseId: ghId },
            ...(isObjId ? [{ _id: ghId }] : [])
          ]
        }).lean();
        if (gh) query.guestHouseId = gh._id;
      }
    } else if (guestHouseId) {
      const isObjId = isObjectId(guestHouseId);
      const gh = await GuestHouse.findOne({
        $or: [
          { guestHouseId },
          ...(isObjId ? [{ _id: guestHouseId }] : [])
        ]
      }).lean();

      const targetId = gh ? gh._id : (isObjId ? new mongoose.Types.ObjectId(guestHouseId) : null);
      if (targetId) query.guestHouseId = targetId;
    }

    if (status && status !== "all") {
      query.status = status;
    }

    if (startDate || endDate) {
      if (startDate) {
        const start = new Date(`${startDate}T00:00:00.000Z`);
        if (Number.isNaN(start.getTime())) {
          return res.status(400).json({ message: "Invalid start date" });
        }
        query.checkOut = { $gt: start };
      }

      if (endDate) {
        const end = new Date(`${endDate}T23:59:59.999Z`);
        if (Number.isNaN(end.getTime())) {
          return res.status(400).json({ message: "Invalid end date" });
        }
        query.checkIn = { $lt: end };
      }
    }

    const [totalCount, bookings] = await Promise.all([
      Booking.countDocuments(query),
      Booking.find(query)
        .populate("userId", "email firstName lastName phone")
        .populate("guestHouseId", "guestHouseId guestHouseName location")
        .populate("roomIds", "roomNumber roomType")
        .populate("bedId", "bedNumber bedType")
        .populate("bedIds", "bedNumber bedType")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const totalPages = Math.ceil(totalCount / limit);

    res.json({ bookings: decodeBookingMedia(bookings), totalCount, totalPages, currentPage: page, limit });
  } catch (error) {
    console.error("Error fetching all bookings:", error);
    res.status(500).json({ message: "Server error fetching bookings" });
  }
};

export const exportDailyBookings = async (req, res) => {
  try {
    const { Booking, GuestHouse, Payment } = req.tenantModels;
    const { date, startDate, endDate, status } = req.body || {};
    const user = req.user;

    const query = {};

    if (date) {
      const startOfDay = new Date(`${date}T00:00:00.000Z`);
      const endOfDay = new Date(`${date}T23:59:59.999Z`);
      query.createdAt = { $gte: startOfDay, $lte: endOfDay };
    } else if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(`${startDate}T00:00:00.000Z`);
      if (endDate) query.createdAt.$lte = new Date(`${endDate}T23:59:59.999Z`);
    }

    if (status && status !== 'all') {
      query.status = status;
    }

    if ((user?.role === 'ADMIN' || user?.role === 'HOTEL_ADMIN') && user.assignedGuestHouseId) {
      const ghId = typeof user.assignedGuestHouseId === 'object'
        ? user.assignedGuestHouseId.guestHouseId
        : user.assignedGuestHouseId;
      if (ghId) {
        const isObjId = isObjectId(ghId);
        const gh = await GuestHouse.findOne({
          $or: [
            { guestHouseId: ghId },
            ...(isObjId ? [{ _id: ghId }] : [])
          ]
        }).lean();
        if (gh) query.guestHouseId = gh._id;
      }
    }

    const bookings = await Booking.find(query)
      .populate("userId", "firstName lastName email phone")
      .populate("guestHouseId", "guestHouseId guestHouseName location")
      .populate("roomIds", "roomNumber roomType price")
      .populate("bedId", "bedNumber bedType")
      .populate("bedIds", "bedNumber bedType")
      .sort({ createdAt: -1 })
      .lean();

    // Query payments associated with these bookings
    const bookingIds = bookings.map(b => b._id);
    let paymentsByBooking = {};
    if (Payment && bookingIds.length > 0) {
      const payments = await Payment.find({ bookingId: { $in: bookingIds } }).lean();
      payments.forEach(p => {
        const bId = String(p.bookingId);
        if (!paymentsByBooking[bId]) {
          paymentsByBooking[bId] = [];
        }
        paymentsByBooking[bId].push(p);
      });
    }

    const headers = [
      "Booking ID", "Applied On", "Status", "Guest House", "User Name", "User Email", "User Phone",
      "Check In", "Check Out", "Room", "Bed", "Amount Paid (INR)", "Payment Method", "Taxes (INR)", "Special Requests"
    ];

    const escapeValue = (value) => {
      if (value === null || value === undefined) return '""';
      const stringValue = typeof value === 'object' ? JSON.stringify(value) : String(value);
      return `"${stringValue.replace(/"/g, '""')}"`;
    };

    const rows = bookings.map((b) => {
      const payments = paymentsByBooking[String(b._id)] || [];
      const totalPaid = payments.reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0);
      const totalTaxes = payments.reduce((sum, p) => sum + (Number(p.taxesTotal) || 0), 0);
      const methods = [...new Set(payments.map(p => p.paymentMethod).filter(Boolean))].join('; ');

      return [
        escapeValue(b.bookingId || `BK-${String(b._id).slice(-8).toUpperCase()}`),
        escapeValue(b.createdAt ? new Date(b.createdAt).toISOString() : ""),
        escapeValue(b.status || ""),
        escapeValue(b.guestHouseId?.guestHouseName || ""),
        escapeValue(`${b.userId?.firstName || ""} ${b.userId?.lastName || ""}`.trim()),
        escapeValue(b.userId?.email || ""),
        escapeValue(b.userId?.phone || ""),
        escapeValue(b.checkIn ? new Date(b.checkIn).toISOString() : ""),
        escapeValue(b.checkOut ? new Date(b.checkOut).toISOString() : ""),
        escapeValue(formatBookingRoomsLabel(b)),
        escapeValue(formatBookingBedsLabel(b)),
        escapeValue(totalPaid ? totalPaid.toFixed(2) : "0.00"),
        escapeValue(methods || "—"),
        escapeValue(totalTaxes ? totalTaxes.toFixed(2) : "0.00"),
        escapeValue(b.specialRequests || ""),
      ];
    });

    const csvContent = [headers.join(","), ...rows.map((row) => row.join(","))].join("\n");

    const filename = date ? `bookings-${date}.csv` : `bookings-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    return res.status(200).send(csvContent);
  } catch (error) {
    console.error("Error exporting daily bookings:", error);
    return res.status(500).json({ success: false, error: "Server error while exporting bookings" });
  }
};

export const getUserBookingHistory = async (req, res) => {
  try {
    const { Booking } = req.tenantModels;
    const userId = req.params.userId || req.body.userId;
    if (!userId) {
      return res.status(400).json({ success: false, message: "User ID is required" });
    }

    const bookings = await Booking.find({ userId })
      .populate("guestHouseId", "guestHouseId guestHouseName location")
      .populate("roomIds", "roomNumber roomType price")
      .populate("bedId", "bedNumber bedType")
      .populate("bedIds", "bedNumber bedType")
      .sort({ createdAt: -1 })
      .lean();

    const formattedBookings = bookings.map((b) => ({
      ...decodeBookingMedia(b),
      bookingId: b.bookingId || `BK-${String(b._id).slice(-8).toUpperCase()}`,
    }));

    return res.status(200).json({ success: true, bookings: formattedBookings });
  } catch (error) {
    console.error("Error fetching user booking history:", error);
    return res.status(500).json({ success: false, message: "Server error fetching user booking history" });
  }
};

export const getMyBookings = async (req, res) => {
  try {
    const { Booking } = req.tenantModels;
    const userId = req.user?._id || req.body.userId;
    const bookings = await Booking.find({ userId })
      .populate("guestHouseId", "guestHouseId guestHouseName location")
      .populate("roomIds", "roomNumber roomType")
      .populate("bedId", "bedNumber bedType")
      .populate("bedIds", "bedNumber bedType")
      .sort({ createdAt: -1 })
      .lean();

    const formattedBookings = bookings.map((b) => ({
      ...decodeBookingMedia(b),
      bookingId: b.bookingId || `BK-${String(b._id).slice(-8).toUpperCase()}`,
    }));

    res.json({ bookings: formattedBookings });
  } catch (error) {
    console.error("Error fetching user bookings:", error);
    res.status(500).json({ message: "Server error fetching user bookings" });
  }
};

export const approveBooking = async (req, res) => {
  try {
    const { Booking, Bed, User, GuestHouse, Room } = req.tenantModels;
    const { id } = req.params;

    const booking = await Booking.findById(id);
    if (!booking) return res.status(404).json({ message: "Booking not found" });

    const [user, guestHouse] = await Promise.all([
      User.findById(booking.userId),
      GuestHouse.findById(booking.guestHouseId)
    ]);

    if (!user || !guestHouse) {
      return res.status(404).json({ message: "User or Guest House not found" });
    }

    const approvedBedIds = getBookingBedIdStrings(booking);
    const [updatedBooking] = await Promise.all([
      Booking.findByIdAndUpdate(id, { status: "approved" }, { new: true }),
      approvedBedIds.length > 0 ? Bed.updateMany({ _id: { $in: approvedBedIds } }, { isAvailable: false }) : Promise.resolve()
    ]);

    res.json({ message: "Booking approved successfully", booking: updatedBooking });

    const { sendEmail: shouldSendEmail, sendWhatsapp: shouldSendWhatsapp } = await getNotificationConfig(req.tenantModels, guestHouse);

    if (shouldSendEmail) {
      sendEmail({
        to: user.email,
        subject: "✅ Booking Approved",
        html: bookingStatusUpdate(user, updatedBooking, guestHouse, "approved"),
      }).catch(err => console.error("❌ Failed to send approval email:", err));
    }

    if (shouldSendWhatsapp) {
      Room.find({ _id: { $in: updatedBooking.roomIds || [] } })
        .then(rooms => sendBookingWhatsApp({
          to: user.phone,
          guestHouseName: guestHouse.guestHouseName,
          checkIn: updatedBooking.checkIn,
          checkOut: updatedBooking.checkOut,
          roomNumber: rooms.map(r => `Room ${r.roomNumber}`).join(", ") || "N/A",
        }))
        .catch(err => console.error("❌ WhatsApp send error (approve):", err));
    }

    logAction({
      action: "BOOKING_APPROVED",
      entityType: "Booking",
      entityId: updatedBooking._id,
      performedBy: req.user?.email || "Admin",
      details: { status: "approved" },
    }, req.tenantDb).catch(err => console.error("❌ Audit log error:", err));
  } catch (error) {
    console.error("Error approving booking:", error);
    res.status(500).json({ message: "Server error approving booking" });
  }
};

export const rejectBooking = async (req, res) => {
  try {
    const { Booking, User, GuestHouse, Room } = req.tenantModels;
    const { id } = req.params;

    const booking = await Booking.findById(id);
    if (!booking) return res.status(404).json({ message: "Booking not found" });

    const [user, guestHouse] = await Promise.all([
      User.findById(booking.userId),
      GuestHouse.findById(booking.guestHouseId)
    ]);

    if (!user || !guestHouse) {
      return res.status(404).json({ message: "User or Guest House not found" });
    }

    const updatedBooking = await Booking.findByIdAndUpdate(
      id, 
      { status: "rejected" }, 
      { new: true }
    );

    res.json({ message: "Booking rejected successfully", booking: updatedBooking });

    const { sendEmail: shouldSendEmailReject, sendWhatsapp: shouldSendWhatsappReject } = await getNotificationConfig(req.tenantModels, guestHouse);

    if (shouldSendEmailReject) {
      sendEmail({
        to: user.email,
        subject: "❌ Booking Rejected",
        html: bookingStatusUpdate(user, updatedBooking, guestHouse, "rejected"),
      }).catch(err => console.error("❌ Failed to send rejection email:", err));
    }

    if (shouldSendWhatsappReject) {
      Room.find({ _id: { $in: updatedBooking.roomIds || [] } })
        .then(rooms => sendBookingWhatsApp({
          to: user.phone,
          guestHouseName: guestHouse.guestHouseName,
          checkIn: updatedBooking.checkIn,
          checkOut: updatedBooking.checkOut,
          roomNumber: rooms.map(r => `Room ${r.roomNumber}`).join(", ") || "N/A",
        }))
        .catch(err => console.error("❌ WhatsApp send error (reject):", err));
    }

    logAction({
      action: "BOOKING_REJECTED",
      entityType: "Booking",
      entityId: updatedBooking._id,
      performedBy: req.user?.email || "Admin",
      details: { status: "rejected" },
    }, req.tenantDb).catch(err => console.error("❌ Audit log error:", err));
  } catch (error) {
    console.error("Error rejecting booking:", error);
    res.status(500).json({ message: "Server error rejecting booking" });
  }
};

export const checkAvailability = async (req, res) => {
  try {
    const { GuestHouse, Booking, Room, Bed } = req.tenantModels;
    const { guestHouseId, checkIn, checkOut, excludeBookingId } = req.body;

    if (!guestHouseId || !checkIn || !checkOut) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    const isObjId = isObjectId(guestHouseId);
    const guestHouse = await GuestHouse.findOne({
      $or: [
        { guestHouseId },
        ...(isObjId ? [{ _id: guestHouseId }] : []),
      ],
    });

    if (!guestHouse) {
      return res.status(404).json({ message: "Guest house not found" });
    }

    const bookingQuery = {
      guestHouseId: guestHouse._id,
      status: { $in: ["approved", "confirmed", "checked-in"] },
      $or: [
        {
          checkIn: { $lte: new Date(checkOut) },
          checkOut: { $gte: new Date(checkIn) },
        },
      ],
    };

    if (excludeBookingId && isObjectId(excludeBookingId)) {
      bookingQuery._id = { $ne: new mongoose.Types.ObjectId(excludeBookingId) };
    }

    const overlappingBookings = await Booking.find(bookingQuery)
      .populate("roomIds", "roomNumber roomType")
      .populate("bedId", "bedNumber bedType")
      .populate("bedIds", "bedNumber bedType");

    const unavailableBeds = [
      ...new Set(overlappingBookings.flatMap((b) => getBookingBedIdStrings(b))),
    ];

    const rooms = await Room.find({
      $or: [
        { guestHouseId: guestHouse.guestHouseId },
        { guestHouseId: guestHouse._id },
        { guestHouseId: String(guestHouse._id) },
      ],
      isActive: true,
    });

    const unavailableRooms = [];

    for (const room of rooms) {
      const hasRoomLevelBooking = overlappingBookings.some(
        (b) => getBookingBedIdStrings(b).length === 0 && getBookingRoomIdStrings(b).includes(room._id.toString())
      );

      if (hasRoomLevelBooking) {
        unavailableRooms.push(room._id.toString());
        continue;
      }

      const totalBeds = await Bed.countDocuments({ roomId: room._id, isActive: true });
      if (totalBeds === 0) continue;

      const bookedBedsInRoom = overlappingBookings.filter(
        (booking) => getBookingBedIdStrings(booking).length > 0 && getBookingRoomIdStrings(booking).includes(room._id.toString())
      );

      const bookedBedIds = new Set(
        bookedBedsInRoom.flatMap((b) => getBookingBedIdStrings(b))
      );

      if (bookedBedIds.size >= totalBeds) {
        unavailableRooms.push(room._id.toString());
      }
    }

    res.json({ unavailableRooms, unavailableBeds });
  } catch (error) {
    console.error("Error checking availability:", error);
    res.status(500).json({ message: "Server error while checking availability" });
  }
};

export const cancelBooking = async (req, res) => {
  try {
    const { Booking, Bed, User, GuestHouse, Room } = req.tenantModels;
    const { id } = req.params;

    const booking = await Booking.findById(id);
    if (!booking) return res.status(404).json({ message: "Booking not found" });

    if (booking.status === "cancelled") {
      return res.status(400).json({ message: "Booking is already cancelled" });
    }

    const [user, guestHouse] = await Promise.all([
      User.findById(booking.userId),
      GuestHouse.findById(booking.guestHouseId),
    ]);

    const updatedBooking = await Booking.findByIdAndUpdate(
      id,
      { status: "cancelled" },
      { new: true }
    );

    const cancelledBedIds = getBookingBedIdStrings(booking);
    if (cancelledBedIds.length > 0) {
      await Bed.updateMany({ _id: { $in: cancelledBedIds } }, { isAvailable: true });
    }

    res.json({ message: "Booking cancelled successfully", booking: updatedBooking });

    if (user && guestHouse) {
      const { sendEmail: shouldSendEmailCancel, sendWhatsapp: shouldSendWhatsappCancel } = await getNotificationConfig(req.tenantModels, guestHouse);

      if (shouldSendEmailCancel) {
        sendEmail({
          to: user.email,
          subject: "🚫 Booking Cancelled",
          html: bookingStatusUpdate(user, updatedBooking, guestHouse, "cancelled"),
        }).catch(err => console.error("❌ Failed to send cancellation email:", err));
      }

      if (shouldSendWhatsappCancel) {
        Room.find({ _id: { $in: updatedBooking.roomIds || [] } })
          .then(rooms => sendCancelWhatsApp({
            to: user.phone,
            roomNumber: rooms.map(r => `Room ${r.roomNumber}`).join(", ") || "N/A",
            guestHouseName: guestHouse.guestHouseName,
          }))
          .catch(err => console.error("❌ WhatsApp send error (cancel):", err));
      }
    }

    logAction({
      action: "BOOKING_CANCELLED",
      entityType: "Booking",
      entityId: updatedBooking._id,
      performedBy: req.user?.email || "Admin",
      details: { status: "cancelled" },
    }, req.tenantDb).catch(err => console.error("❌ Audit log error:", err));
  } catch (error) {
    console.error("Error cancelling booking:", error);
    res.status(500).json({ message: "Server error cancelling booking" });
  }
};

export const getApprovedBookingsForCalendar = async (req, res) => {
  try {
    const { Booking, GuestHouse } = req.tenantModels;
    const { startDate, endDate, guestHouseId } = req.body || {};
    const query = { status: { $in: ["pending", "approved", "cancelled"] } };
    const user = req.user;

    // A calendar only needs bookings that overlap its visible dates. Returning
    // the complete booking history made this endpoint grow linearly over time.
    const start = new Date(startDate);
    const end = new Date(endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start >= end) {
      return res.status(400).json({ message: "A valid calendar startDate and endDate are required" });
    }

    query.checkIn = { $lt: end };
    query.checkOut = { $gt: start };

    if ((user?.role === 'ADMIN' || user?.role === 'HOTEL_ADMIN') && user.assignedGuestHouseId) {
      const ghId = typeof user.assignedGuestHouseId === 'object'
        ? user.assignedGuestHouseId.guestHouseId
        : user.assignedGuestHouseId;
      if (ghId) {
        const isObjId = isObjectId(ghId) && /^[a-f\d]{24}$/i.test(ghId);
        if (isObjId) {
          query.guestHouseId = new mongoose.Types.ObjectId(ghId);
        } else {
          const gh = await GuestHouse.findOne({ guestHouseId: ghId }).select('_id').lean();
          if (gh) query.guestHouseId = gh._id;
        }
      }
    } else if (guestHouseId) {
      const isObjId = isObjectId(guestHouseId);
      const gh = isObjId
        ? { _id: new mongoose.Types.ObjectId(guestHouseId) }
        : await GuestHouse.findOne({ guestHouseId }).select('_id').lean();
      if (gh) query.guestHouseId = gh._id;
    }

    const bookings = await Booking.find(query)
      .select('_id userId guestHouseId roomIds bedId bedIds checkIn checkOut status isCheckedOut')
      .populate("userId", "firstName lastName email")
      .populate({ path: "guestHouseId", select: "guestHouseName", options: { strictPopulate: false } })
      .populate("roomIds", "roomNumber roomType")
      .populate("bedId", "bedNumber bedType")
      .populate("bedIds", "bedNumber bedType")
      .sort({ checkIn: 1 })
      .lean();

    res.json({ bookings });
  } catch (error) {
    console.error("Error fetching approved bookings for calendar:", error);
    res.status(500).json({ message: "Server error fetching calendar bookings" });
  }
};

export const getBookingById = async (req, res) => {
  try {
    const { Booking, User } = req.tenantModels;
    let booking = await Booking.findById(req.params.id)
      .populate("userId", "firstName lastName email phone address dateOfBirth gender nationality identityType identityNumber emergencyContactName emergencyContactPhone")
      .populate("guestHouseId", "guestHouseId guestHouseName location")
      .populate("roomIds", "roomNumber roomType _id")
      .populate("bedId", "bedNumber bedType _id")
      .populate("bedIds", "bedNumber bedType _id")
      .lean();

    if (!booking) return res.status(404).json({ message: "Booking not found" });

    // Fallback if userId was not populated (e.g. unpopulated ObjectId or cross-tenant user)
    if (!booking.userId || typeof booking.userId !== 'object' || !booking.userId.firstName) {
      const rawUserId = booking.userId?._id || booking.userId;
      if (rawUserId) {
        let u = await User.findById(rawUserId).lean();
        if (!u && DefaultUser) {
          u = await DefaultUser.findById(rawUserId).lean();
        }
        if (u) {
          booking.userId = u;
        }
      }
    }

    // Top-level property bridge for direct and legacy accesses
    if (booking.userId && typeof booking.userId === 'object') {
      booking.fullName = booking.fullName || `${booking.userId.firstName || ''} ${booking.userId.lastName || ''}`.trim();
      booking.email = booking.email || booking.userId.email || '';
      booking.phone = booking.phone || booking.userId.phone || '';
      booking.address = booking.address || booking.userId.address || '';
      booking.identityType = booking.identityType || booking.userId.identityType || '';
      booking.identityNumber = booking.identityNumber || booking.userId.identityNumber || '';
      booking.emergencyContactName = booking.emergencyContactName || booking.userId.emergencyContactName || '';
      booking.emergencyContactPhone = booking.emergencyContactPhone || booking.userId.emergencyContactPhone || '';
      booking.dateOfBirth = booking.dateOfBirth || booking.userId.dateOfBirth || null;
      booking.gender = booking.gender || booking.userId.gender || '';
      booking.nationality = booking.nationality || booking.userId.nationality || 'Indian';
    }

    const decodedBooking = decodeBookingMedia(booking);

    if (!decodedBooking.verificationImage) {
      const primaryGuest = decodedBooking.guests?.find((g) => g.role === 'PRIMARY');
      if (primaryGuest?.document?.url) {
        decodedBooking.verificationImage = primaryGuest.document.url;
      }
    }

    res.json({ booking: decodedBooking });
  } catch (error) {
    console.error("Error fetching booking:", error);
    res.status(500).json({ message: "Server error fetching booking" });
  }
};

export const updateAdminBooking = async (req, res) => {
  try {
    const { Booking, GuestHouse, Room, Bed } = req.tenantModels;
    const { id } = req.params;
    const {
      guestHouseId, bedId,
      checkIn, checkOut,
      status,
      fullName: rawFullName, firstName, lastName, email, phone, address,
      dateOfBirth, gender, nationality,
      identityType, identityNumber,
      emergencyContactName, emergencyContactPhone,
      specialRequests,
    } = req.body;

    const fullName = (rawFullName || `${firstName || ''} ${lastName || ''}`).trim();

    const roomIds = parseRoomIds(req.body);
    const selectedBedIds = parseBedIds(req.body);
    const selectedBedId = selectedBedIds[0] || null;

    if (!guestHouseId || roomIds.length === 0 || !checkIn || !checkOut || !fullName || !email || !phone || !address || !identityType) {
      return res.status(400).json({ message: "Required fields are missing" });
    }

    const checkInDate = new Date(checkIn);
    const checkOutDate = new Date(checkOut);
    if (Number.isNaN(checkInDate.getTime()) || Number.isNaN(checkOutDate.getTime()) || checkOutDate <= checkInDate) {
      return res.status(400).json({ message: "Check-out must be after check-in" });
    }

    const isObjectIdGH2 = isObjectId(guestHouseId);
    const [guestHouse, rooms, selectedBeds, overlapResult] = await Promise.all([
      GuestHouse.findOne({
        $or: [
          { guestHouseId },
          ...(isObjectIdGH2 ? [{ _id: guestHouseId }] : []),
        ],
      }),
      Room.find({ _id: { $in: roomIds } }),
      selectedBedIds.length > 0 ? Bed.find({ _id: { $in: selectedBedIds } }) : Promise.resolve([]),
      checkRoomAvailability({ Booking, roomIds, bedIds: selectedBedIds, checkInDate, checkOutDate, excludeId: id }),
    ]);

    if (!guestHouse) {
      return res.status(404).json({ message: "Selected guest house was not found" });
    }

    if (rooms.length !== roomIds.length) {
      return res.status(404).json({ message: "One or more selected rooms were not found" });
    }

    const invalidRoom = rooms.find((room) => {
      const roomGhId = String(room.guestHouseId || '');
      const targetGhId = String(guestHouse.guestHouseId || '');
      const targetObjId = String(guestHouse._id || '');
      return roomGhId !== targetGhId && roomGhId !== targetObjId;
    });
    if (invalidRoom) {
      return res.status(400).json({ message: "All selected rooms must belong to the chosen guest house" });
    }

    if (selectedBedIds.length > 0 && selectedBeds.length !== selectedBedIds.length) {
      return res.status(404).json({ message: "One or more selected beds were not found" });
    }

    if (selectedBeds.length > 0) {
      const roomIdSet = new Set(roomIds.map((r) => String(r)));
      const invalidBed = selectedBeds.find((b) => !roomIdSet.has(String(b.roomId || '')));
      if (invalidBed) {
        return res.status(400).json({ message: "All selected beds must belong to the selected room(s)" });
      }
    }

    if (overlapResult.conflict) {
      return res.status(409).json({ message: overlapResult.message });
    }

    const familyMembers = parseFamilyMembers(req.body.familyMembers);
    const familyMemberImageUrls = req.familyMemberImageUrls || {};
    const familyMembersWithImages = familyMembers.map((member, i) => ({
      ...member,
      ...(familyMemberImageUrls[i] ? { verificationImage: familyMemberImageUrls[i] } : {}),
    }));

    const existingBooking = await Booking.findById(id).lean();
    if (existingBooking?.userId) {
      upsertNormalUser({
        fullName, email, phone, address,
        dateOfBirth: dateOfBirth || null,
        gender: gender || null,
        nationality, identityType, identityNumber,
        emergencyContactName, emergencyContactPhone,
      }, req.tenantDb).catch((err) => console.error("NormalUser upsert error:", err));
    }

    const primaryRoomId = roomIds[0];

    const updatedGuests = [
      {
        role: "PRIMARY",
        name: fullName,
        relation: "",
        document: req.verificationImageUrl
          ? {
              label: identityType || "Identity Document",
              url: req.verificationImageUrl,
              uploadedVia: "manual",
              uploadedAt: new Date(),
            }
          : existingBooking?.guests?.find((g) => g.role === "PRIMARY")?.document ||
            (existingBooking?.verificationImage
              ? {
                  label: identityType || "Identity Document",
                  url: existingBooking.verificationImage,
                  uploadedVia: "manual",
                  uploadedAt: existingBooking.createdAt,
                }
              : undefined),
      },
      ...familyMembersWithImages.map((m, idx) => {
        const existingMemberDoc = existingBooking?.guests?.filter((g) => g.role === "FAMILY_MEMBER")?.[idx]?.document;
        return {
          role: "FAMILY_MEMBER",
          name: m.name,
          relation: m.relation || "",
          age: m.age,
          document: m.verificationImage
            ? {
                label: "Family Verification Document",
                url: m.verificationImage,
                uploadedVia: "manual",
                uploadedAt: new Date(),
              }
            : existingMemberDoc,
        };
      }),
    ];

    const updateData = {
      guestHouseId: guestHouse._id,
      roomIds,
      bedId: selectedBedId,
      bedIds: selectedBedIds,
      checkIn: checkInDate,
      checkOut: checkOutDate,
      familyMembers: familyMembersWithImages,
      guests: updatedGuests,
      specialRequests: specialRequests?.trim(),
    };

    const normalizedStatus = String(status || '').trim().toLowerCase();
    if (['pending', 'approved', 'cancelled'].includes(normalizedStatus)) {
      updateData.status = normalizedStatus;
    }

    if (req.verificationImageUrl) {
      updateData.verificationImage = req.verificationImageUrl;
    }

    const updated = await Booking.findByIdAndUpdate(id, updateData, { new: true });
    if (!updated) return res.status(404).json({ message: "Booking not found" });

    logAction({
      action: "ADMIN_BOOKING_UPDATED",
      entityType: "Booking",
      entityId: updated._id,
      performedBy: req.user?.email || "Admin",
      details: { guestHouseId, roomIds, bedIds: selectedBedIds, checkIn, checkOut, ...(updateData.status ? { status: updateData.status } : {}) },
    }, req.tenantDb).catch((err) => console.error("Audit log error:", err));

    return res.status(200).json({ message: "Booking updated successfully", booking: updated });
  } catch (error) {
    console.error("Error updating admin booking:", error);
    return res.status(500).json({ message: error.message || "Server error updating booking" });
  }
};

export const updateBookingStatus = async (req, res) => {
  try {
    const { Booking } = req.tenantModels;
    const { id } = req.params;
    const nextStatus = String(req.body?.status || '').trim().toLowerCase();

    if (!['pending', 'approved', 'cancelled'].includes(nextStatus)) {
      return res.status(400).json({ message: "Invalid status. Allowed values: pending, approved, cancelled" });
    }

    const updated = await Booking.findByIdAndUpdate(
      id,
      { status: nextStatus },
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({ message: "Booking not found" });
    }

    const dbName = req.tenantDb?.name || 'default';
    await deletePatternCache(`tenant:${dbName}:*`);

    logAction({
      action: "BOOKING_STATUS_UPDATED",
      entityType: "Booking",
      entityId: updated._id,
      performedBy: req.user?.email || "Admin",
      details: { status: nextStatus },
    }, req.tenantDb).catch((err) => console.error("Audit log error:", err));

    return res.status(200).json({ message: "Booking status updated", booking: updated });
  } catch (error) {
    console.error("Error updating booking status:", error);
    return res.status(500).json({ message: error.message || "Server error updating booking status" });
  }
};
