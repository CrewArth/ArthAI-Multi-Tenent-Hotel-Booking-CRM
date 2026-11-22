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

export const generateHotelScopedCredentials = async (hotelName, User) => {
  const baseDomain = hotelEmailDomain(hotelName) || 'hotel';
  const cleanBase = baseDomain.replace(/^[0-9]+/, '') || 'hotel';

  let haUsername = ('ha' + cleanBase).slice(0, 24);
  let admUsername = ('adm' + cleanBase).slice(0, 24);

  // If User model is provided, check for uniqueness and append suffix if taken
  if (User) {
    let suffix = 1;
    while (await User.exists({ credentialUsername: haUsername })) {
      haUsername = (`ha${cleanBase}`.slice(0, 20) + suffix).slice(0, 28);
      suffix++;
    }

    suffix = 1;
    while (await User.exists({ credentialUsername: admUsername })) {
      admUsername = (`adm${cleanBase}`.slice(0, 20) + suffix).slice(0, 28);
      suffix++;
    }
  }

  const haEmail = buildAdminCredentialEmail(haUsername, hotelName);
  const admEmail = buildAdminCredentialEmail(admUsername, hotelName);

  return {
    hotelAdmin: {
      username: haUsername,
      email: haEmail,
      password: generateSecurePassword(12),
      role: 'HOTEL_ADMIN',
    },
    admin: {
      username: admUsername,
      email: admEmail,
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
