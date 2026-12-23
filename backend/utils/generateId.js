import crypto from 'crypto';
import CounterModel from '../models/Counter.js';
import { encrypt, decrypt } from './encryption.js';

const PREFIX_MAP = {
  guesthouse: 'GH',
  room:       'RM',
  bed:        'BD',
  booking:    'BK',
  user:       'USR',
};

const ALPHANUMERIC_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

const pad = (n, width = 3) => String(n).padStart(width, '0');

const resolveCounterModel = (tenantDbOrCounter) => {
  if (tenantDbOrCounter?.model) {
    return tenantDbOrCounter.model('Counter');
  }
  if (tenantDbOrCounter?.models?.Counter) {
    return tenantDbOrCounter.models.Counter;
  }
  return CounterModel;
};

const getPrefix = (type) => {
  const key = type.toLowerCase();
  if (PREFIX_MAP[key]) return PREFIX_MAP[key];

  return key
    .replace(/[aeiou]/g, '')
    .slice(0, 3)
    .toUpperCase()
    || key.slice(0, 3).toUpperCase();
};

/**
 * Generates a cryptographically random uppercase alphanumeric code.
 */
export const generateAlphanumericCode = (length = 6) => {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += ALPHANUMERIC_CHARS[crypto.randomInt(0, ALPHANUMERIC_CHARS.length)];
  }
  return code;
};

/**
 * Formats a Date as YYMMDD (e.g. 2026-12-22 -> "261222") in Asia/Kolkata timezone.
 */
const getDateStamp = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: '2-digit',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const yy = parts.find((p) => p.type === 'year')?.value || '00';
  const mm = parts.find((p) => p.type === 'month')?.value || '01';
  const dd = parts.find((p) => p.type === 'day')?.value || '01';
  return `${yy}${mm}${dd}`;
};

/**
 * Generic atomic counter-based ID generator (kept for room, bed, user, etc.).
 */
export const generateId = async (type, tenantDbOrCounter = null) => {
  const prefix = getPrefix(type);
  const counterId = `counter_${type.toLowerCase()}`;
  const Counter = resolveCounterModel(tenantDbOrCounter);

  const counter = await Counter.findByIdAndUpdate(
    counterId,
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  return `${prefix}${pad(counter.seq)}`;
};

/**
 * Scalable, collision-safe Booking ID generator.
 * Format: BK-YYMMDD-0001 (atomic daily counter; expands naturally beyond 9,999/day).
 * Falls back to BK-YYMMDD-XXXXXX (crypto random alphanumeric) if counter is unavailable.
 */
export const generateBookingId = async (tenantDbOrCounter = null, { date = new Date(), prefix = 'BK' } = {}) => {
  const dateStamp = getDateStamp(date);
  const counterId = `counter_booking_${dateStamp}`;

  try {
    const Counter = resolveCounterModel(tenantDbOrCounter);
    const counter = await Counter.findByIdAndUpdate(
      counterId,
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    );
    return `${prefix}-${dateStamp}-${pad(counter.seq, 4)}`;
  } catch (error) {
    console.warn('[generateBookingId] Counter fallback triggered:', error?.message);
    return `${prefix}-${dateStamp}-${generateAlphanumericCode(6)}`;
  }
};

/**
 * Generates a unique 6-character uppercase alphanumeric GuestHouse ID (e.g. "A7K9M2").
 * Checks existing documents in a bounded retry loop (36^6 ≈ 2.17B combinations).
 */
export const generateUniqueGuestHouseId = async (GuestHouseModel, { length = 6, maxAttempts = 10 } = {}) => {
  if (!GuestHouseModel || typeof GuestHouseModel.exists !== 'function') {
    throw new Error('A valid GuestHouse Mongoose model is required to generate a unique guestHouseId.');
  }

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const candidate = generateAlphanumericCode(length);
    const exists = await GuestHouseModel.exists({ guestHouseId: candidate });
    if (!exists) {
      return candidate;
    }
  }

  throw new Error(`Unable to generate a unique ${length}-character guestHouseId after ${maxAttempts} attempts.`);
};

/**
 * Encrypts / encodes an image or document URL for storage in MongoDB.
 * Safe against null/empty values and double-encoding.
 */
export const encodeUrl = (value) => {
  if (!value || typeof value !== 'string') return value;
  return encrypt(value.trim());
};

/**
 * Decrypts / decodes an image or document URL read from MongoDB.
 * Legacy plain-text URLs are returned unchanged.
 */
export const decodeUrl = (value) => {
  if (!value || typeof value !== 'string') return value;
  return decrypt(value);
};

/**
 * Decodes all image/document URLs on a lean Booking object (or array of bookings).
 */
export const decodeBookingMedia = (booking) => {
  if (!booking) return booking;
  if (Array.isArray(booking)) {
    return booking.map(decodeBookingMedia);
  }

  const decoded = { ...booking };

  if (decoded.verificationImage) {
    decoded.verificationImage = decodeUrl(decoded.verificationImage);
  }

  if (Array.isArray(decoded.familyMembers)) {
    decoded.familyMembers = decoded.familyMembers.map((member) =>
      member?.verificationImage
        ? { ...member, verificationImage: decodeUrl(member.verificationImage) }
        : member
    );
  }

  if (Array.isArray(decoded.guests)) {
    decoded.guests = decoded.guests.map((guest) =>
      guest?.document?.url
        ? {
            ...guest,
            document: { ...guest.document, url: decodeUrl(guest.document.url) },
          }
        : guest
    );
  }

  return decoded;
};

/**
 * Decodes the image URL on a lean GuestHouse object (or array of guesthouses).
 */
export const decodeGuestHouseMedia = (guestHouse) => {
  if (!guestHouse) return guestHouse;
  if (Array.isArray(guestHouse)) {
    return guestHouse.map(decodeGuestHouseMedia);
  }
  if (!guestHouse.image) return guestHouse;
  return { ...guestHouse, image: decodeUrl(guestHouse.image) };
};
