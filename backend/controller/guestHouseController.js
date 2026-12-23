import { logAction } from '../utils/auditLogger.js';
import { deleteFromS3 } from "../utils/s3Client.js";
import { generateUniqueGuestHouseId, decodeGuestHouseMedia, decodeUrl } from '../utils/generateId.js';
import { getCache, setCache, deletePatternCache } from '../config/redis.js';
import { isObjectId } from '../utils/isObjectId.js';
import { ensureHotelScopedCredentialIndex, generateHotelScopedCredentials } from '../utils/adminCredentials.js';
import { findCentralUserByEmail, syncCentralUserSafely } from '../utils/centralUserDirectory.js';

const MAX_GUEST_HOUSES = 4;

export const createGuestHouse = async (req, res) => {
  try {
    const { GuestHouse, Configuration } = req.tenantModels;
    const { guestHouseName, description } = req.body;

    // Check guest house limit
    const guestHouseCount = await GuestHouse.countDocuments();
    if (guestHouseCount >= MAX_GUEST_HOUSES) {
      return res.status(400).json({ 
        message: `Maximum limit of ${MAX_GUEST_HOUSES} guest houses reached. Please delete an existing guest house to add a new one.`,
        limit: MAX_GUEST_HOUSES,
        currentCount: guestHouseCount
      });
    }

    const location = JSON.parse(req.body.location);

    if (!guestHouseName || !location?.city || !location?.state) {
      return res.status(400).json({ message: "Required Fields Missing" });
    }

    const imageUrl = req.optimizedImageUrl || null;
    const newGuestHouseId = await generateUniqueGuestHouseId(GuestHouse);
    const isDynamic = req.body.dynamicPricing === true || req.body.dynamicPricing === 'true';

    const guestHouse = await GuestHouse.create({
      guestHouseId: newGuestHouseId,
      guestHouseName,
      location,
      description,
      image: imageUrl,
      dynamicPricing: isDynamic,
    });

    if (Configuration) {
      await Configuration.findOneAndUpdate(
        { guestHouseId: guestHouse._id },
        { $set: { dynamicRoomPrice: isDynamic, guestHouseId: guestHouse._id } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    }

    await logAction({
      action: 'GUESTHOUSE_CREATED',
      entityType: 'GuestHouse',
      entityId: guestHouse.guestHouseId,
      performedBy: req.user?.email || 'Admin',
      details: {
        guestHouseName: guestHouse.guestHouseName,
        location: guestHouse.location,
        dynamicPricing: isDynamic,
      },
    }, req.tenantDb);

    const dbName = req.tenantDb?.name || 'default';
    await deletePatternCache(`tenant:${dbName}:guesthouse*`);

    const User = req.tenantModels?.User || req.tenantDb.model('User');
    let generatedCredentials = null;

    if (User) {
      try {
        await ensureHotelScopedCredentialIndex(User);
        const creds = await generateHotelScopedCredentials(guestHouseName, User, {
          isEmailTaken: async (email) => Boolean(await findCentralUserByEmail(email)),
        });

        // 1. Hotel Admin
        const hotelAdminUser = await User.create({
          firstName: guestHouseName,
          lastName: 'Admin',
          email: creds.hotelAdmin.email,
          credentialUsername: creds.hotelAdmin.username,
          password: creds.hotelAdmin.password,
          role: 'HOTEL_ADMIN',
          assignedGuestHouseId: guestHouse.guestHouseId,
          isActive: true,
        });
        await syncCentralUserSafely({ user: hotelAdminUser, dbName, tenantId: dbName }, 'create hotel admin');

        // 2. Front-Desk Admin
        const adminUser = await User.create({
          firstName: guestHouseName,
          lastName: 'Manager',
          email: creds.admin.email,
          credentialUsername: creds.admin.username,
          password: creds.admin.password,
          role: 'ADMIN',
          assignedGuestHouseId: guestHouse.guestHouseId,
          isActive: true,
        });
        await syncCentralUserSafely({ user: adminUser, dbName, tenantId: dbName }, 'create admin');

        generatedCredentials = {
          hotelAdmin: {
            email: creds.hotelAdmin.email,
            username: creds.hotelAdmin.username,
            password: creds.hotelAdmin.password,
            role: 'HOTEL_ADMIN',
          },
          admin: {
            email: creds.admin.email,
            username: creds.admin.username,
            password: creds.admin.password,
            role: 'ADMIN',
          },
        };
      } catch (credError) {
        console.error('Failed to auto-generate hotel credentials on guest house creation:', credError);
      }
    }

    res.status(201).json({
      message: "Guest House Created Successfully",
      guestHouse,
      generatedCredentials,
    });
  } catch (error) {
    console.error("Error creating GuestHouse ", error);
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern)[0];
      const friendlyField = field === 'guestHouseName' ? 'Guest House Name' : field;
      return res.status(400).json({ message: `${friendlyField} already exists. Please choose a unique name.` });
    }
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map(err => err.message);
      return res.status(400).json({ message: messages.join(', ') });
    }
    res.status(500).json({ message: error?.message || "Error creating guest house" });
  }
};

// Get all the Guest Houses
export const getGuestHouses = async (req, res) => {
  try {
    const { GuestHouse, Configuration } = req.tenantModels;
    const dbName = req.tenantDb?.name || 'default';
    const cacheKey = `tenant:${dbName}:guesthouses:all`;

    const cached = await getCache(cacheKey);
    if (cached) {
      return res.status(200).json(cached);
    }

    const guestHouses = await GuestHouse.find().sort({ guestHouseId: 1 }).lean();

    const decodedGuestHouses = decodeGuestHouseMedia(guestHouses);
    let enriched = decodedGuestHouses;
    if (Configuration && decodedGuestHouses.length > 0) {
      const configs = await Configuration.find({
        guestHouseId: { $in: decodedGuestHouses.map((g) => g._id) }
      }).lean();
      const configMap = new Map();
      configs.forEach((c) => configMap.set(String(c.guestHouseId), c));

      enriched = decodedGuestHouses.map((gh) => {
        const cfg = configMap.get(String(gh._id));
        const isDynamic = gh.dynamicPricing !== undefined
          ? Boolean(gh.dynamicPricing)
          : Boolean(cfg?.dynamicRoomPrice);
        return {
          ...gh,
          dynamicPricing: isDynamic,
          dynamicRoomPrice: isDynamic,
        };
      });
    }

    await setCache(cacheKey, enriched, 600); // 10 mins TTL

    res.status(200).json(enriched);
  } catch (error) {
    console.error("Error fetching guest houses:", error);
    res.status(500).json({ message: "Server error" });
  }
};

// Toggle Maintenance Mode
export const toggleMaintenanceMode = async (req, res) => {
  try {
    const { GuestHouse } = req.tenantModels;
    const { guestHouseId } = req.params;

    const guestHouse = await GuestHouse.findOne({ guestHouseId });

    if (!guestHouse) {
      return res.status(404).json({ message: 'Guest house not found' });
    }

    guestHouse.maintenance = !guestHouse.maintenance;
    await guestHouse.save();

    await logAction({
      action: 'MAINTENANCE_TOGGLED',
      entityType: 'GuestHouse',
      entityId: guestHouse.guestHouseId,
      performedBy: req.user?.email || 'Admin',
      details: {
        previousStatus: !guestHouse.maintenance,
        newStatus: guestHouse.maintenance,
      },
    }, req.tenantDb);

    const dbName = req.tenantDb?.name || 'default';
    await deletePatternCache(`tenant:${dbName}:guesthouse*`);

    res.json({
      message: `Maintenance mode ${guestHouse.maintenance ? 'activated' : 'deactivated'}`,
      guestHouse,
    });
  } catch (error) {
    console.error('Error toggling maintenance mode:', error);
    res.status(500).json({ message: 'Server error while toggling maintenance mode' });
  }
};

// Delete Guest House
export const deleteGuestHouse = async (req, res) => {
  const { GuestHouse, Room, Bed } = req.tenantModels;
  const guestHouseId = req.params.guestHouseId;

  try {
    const guestHouse = await GuestHouse.findOne({ guestHouseId });
    if (!guestHouse) {
      return res.status(404).json({ error: "Guest House not found" });
    }

    await deleteFromS3(decodeUrl(guestHouse.image));

    const rooms = await Room.find({ guestHouseId });
    const roomIds = rooms.map((room) => room._id);

    await Bed.deleteMany({ roomId: { $in: roomIds } });
    await Room.deleteMany({ guestHouseId });
    await GuestHouse.deleteOne({ guestHouseId });

    try {
      await logAction({
        action: 'GUESTHOUSE_DELETED',
        entityType: 'GuestHouse',
        entityId: guestHouseId,
        performedBy: req.user?.email || 'Admin',
        details: {
          message: 'Guest house deleted permanently, including image on S3',
        },
      }, req.tenantDb);
    } catch (logError) {
      console.warn("Audit log error (continued):", logError.message);
    }

    const dbName = req.tenantDb?.name || 'default';
    await deletePatternCache(`tenant:${dbName}:guesthouse*`);

    return res.json({
      success: true,
      message: "Guest House, image, and associated Rooms & Beds deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting guest house:", error);
    res.status(500).json({ error: "Server error while deleting Guest House" });
  }
};

// Guest House Update Code  
export const updateGuestHouse = async (req, res) => {
  try {
    const { GuestHouse, Configuration } = req.tenantModels;
    const { guestHouseId } = req.params;

    let location = {};
    if (req.body.location) {
      try {
        location = JSON.parse(req.body.location);
      } catch {
        location = req.body.location;
      }
    }

    const updateData = {
      guestHouseName: req.body.guestHouseName,
      description: req.body.description,
      location,
    };

    if (req.optimizedImageUrl) {
      updateData.image = req.optimizedImageUrl;
    }

    if (req.body.dynamicPricing !== undefined) {
      const isDynamic = req.body.dynamicPricing === true || req.body.dynamicPricing === 'true';
      updateData.dynamicPricing = isDynamic;
    }

    const updatedGuestHouse = await GuestHouse.findOneAndUpdate(
      { guestHouseId },
      updateData,
      { new: true }
    );

    if (!updatedGuestHouse) {
      return res.status(404).json({ message: "Guest House not found" });
    }

    if (req.body.dynamicPricing !== undefined && Configuration) {
      const isDynamic = req.body.dynamicPricing === true || req.body.dynamicPricing === 'true';
      await Configuration.findOneAndUpdate(
        { guestHouseId: updatedGuestHouse._id },
        { $set: { dynamicRoomPrice: isDynamic, guestHouseId: updatedGuestHouse._id } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    }

    await logAction({
      action: 'GUESTHOUSE_UPDATED',
      entityType: 'GuestHouse',
      entityId: updatedGuestHouse.guestHouseId,
      performedBy: req.user?.email || 'Admin',
      details: updateData,
    }, req.tenantDb);

    const dbName = req.tenantDb?.name || 'default';
    await deletePatternCache(`tenant:${dbName}:guesthouse*`);

    res.status(200).json({
      message: "Guest House updated successfully",
      guestHouse: updatedGuestHouse,
    });
  } catch (error) {
    console.error("Error updating Guest House:", error);
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern)[0];
      const friendlyField = field === 'guestHouseName' ? 'Guest House Name' : field;
      return res.status(400).json({ message: `${friendlyField} already exists. Please choose a unique name.` });
    }
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map(err => err.message);
      return res.status(400).json({ message: messages.join(', ') });
    }
    res.status(500).json({ message: "Server error while updating Guest House" });
  }
};

// Get single guest house by ID
export const getGuestHouseById = async (req, res) => {
  try {
    const { GuestHouse, Configuration } = req.tenantModels;
    const guestHouseId = req.params.guestHouseId;
    const dbName = req.tenantDb?.name || 'default';
    const cacheKey = `tenant:${dbName}:guesthouse:${guestHouseId}`;

    const cached = await getCache(cacheKey);
    if (cached) {
      return res.status(200).json({ success: true, guestHouse: cached });
    }

    const isObjId = isObjectId(guestHouseId);
    const guestHouse = await GuestHouse.findOne({
      $or: [
        { guestHouseId },
        ...(isObjId ? [{ _id: guestHouseId }] : []),
      ],
    }).lean();

    if (!guestHouse) {
      return res.status(404).json({ message: "Guest House not found" });
    }

    const ghObj = decodeGuestHouseMedia({ ...guestHouse });
    if (Configuration) {
      const cfg = await Configuration.findOne({ guestHouseId: guestHouse._id }).lean();
      const isDynamic = ghObj.dynamicPricing !== undefined
        ? Boolean(ghObj.dynamicPricing)
        : Boolean(cfg?.dynamicRoomPrice);
      ghObj.dynamicPricing = isDynamic;
      ghObj.dynamicRoomPrice = isDynamic;
    }

    await setCache(cacheKey, ghObj, 600);

    res.status(200).json({ success: true, guestHouse: ghObj });
  } catch (error) {
    console.error("Error fetching guest house:", error);
    res.status(500).json({ message: "Server error while fetching guest house" });
  }
};
