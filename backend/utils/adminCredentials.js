import crypto from 'crypto';
import { isObjectId } from './isObjectId.js';

export const normalizeCredentialUsername = (value) => String(value || '').trim().toLowerCase();

export const isValidCredentialUsername = (value) => /^[a-z][a-z0-9]{2,31}$/.test(value);

export const hotelEmailDomain = (hotelName) => String(hotelName || '')
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]/g, '')
  .slice(0, 63);

export const buildAdminCredentialEmail = (username, hotelName) => {
  const cleanUsername = normalizeCredentialUsername(username);
  const domain = hotelEmailDomain(hotelName);
  if (!isValidCredentialUsername(cleanUsername) || !domain) return null;
  return `${cleanUsername}@${domain}.in`;
};

export const generateSecurePassword = (length = 12) => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';
  let password = '';
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) {
    password += chars[bytes[i] % chars.length];
  }
  return password;
};

const migratedCollections = new WeakSet();

export const ensureHotelScopedCredentialIndex = async (User) => {
  const collection = User?.collection;
  if (!collection || typeof collection.indexes !== 'function') return;
  if (migratedCollections.has(collection)) return;

  try {
    const indexes = await collection.indexes();
    const legacyGlobalIndex = indexes.find(
      (idx) => idx.name === 'credentialUsername_1' && idx.unique && !idx.key?.assignedGuestHouseId
    );
    if (legacyGlobalIndex) {
      await collection.dropIndex('credentialUsername_1');
      if (typeof User.createIndexes === 'function') {
        await User.createIndexes();
      }
    }
    migratedCollections.add(collection);
  } catch (err) {
    console.warn('[AdminCredentials] Index migration skipped:', err.message);
  }
};

const nextAvailableAdminCredential = async ({ domain, User, takenEmails, isEmailTaken }) => {
  let suffix = 0;
  while (true) {
    const username = suffix === 0 ? 'admin' : `admin${suffix}`;
    const email = `${username}@${domain}.in`;
    suffix += 1;

    if (takenEmails.has(email)) continue;
    if (User && await User.exists({ email })) continue;
    if (isEmailTaken && await isEmailTaken(email)) continue;

    takenEmails.add(email);
    return { username, email };
  }
};

export const generateHotelScopedCredentials = async (hotelName, User, { isEmailTaken } = {}) => {
  const domain = hotelEmailDomain(hotelName) || 'hotel';
  const takenEmails = new Set();

  const hotelAdminCred = await nextAvailableAdminCredential({
    domain,
    User,
    takenEmails,
    isEmailTaken,
  });

  const adminCred = await nextAvailableAdminCredential({
    domain,
    User,
    takenEmails,
    isEmailTaken,
  });

  return {
    hotelAdmin: {
      username: hotelAdminCred.username,
      email: hotelAdminCred.email,
      password: generateSecurePassword(12),
      role: 'HOTEL_ADMIN',
    },
    admin: {
      username: adminCred.username,
      email: adminCred.email,
      password: generateSecurePassword(12),
      role: 'ADMIN',
    },
  };
};

export const assignedHotelId = (user) => {
  const assignment = user?.assignedGuestHouseId;
  return assignment && typeof assignment === 'object'
    ? assignment.guestHouseId || assignment._id
    : assignment;
};

export const resolveCredentialHotel = (GuestHouse, value) => {
  const id = String(value || '').trim();
  if (!id) return null;
  return GuestHouse.findOne({
    $or: [{ guestHouseId: id }, ...(isObjectId(id) ? [{ _id: id }] : [])],
  });
};
