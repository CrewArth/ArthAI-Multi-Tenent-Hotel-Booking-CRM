/**
 * Safe, idempotent migration script to clean up legacy fields and encode media URLs
 * across all tenant databases (or a single DB via --db=<dbName>).
 *
 * Actions performed:
 *  1. bookings:
 *     - $unset deprecated `bookingSource`
 *     - Backfill missing `bookingId` using generateBookingId()
 *     - Encrypt plain-text `verificationImage`, `familyMembers[].verificationImage`,
 *       and `guests[].document.url`
 *  2. users:
 *     - $unset deprecated `bookingIds`, `totalBookings`, `lastBookingAt`
 *  3. guesthouses:
 *     - Encrypt plain-text `image`
 *     (Note: existing `guestHouseId` values are NOT changed so foreign references stay intact.)
 *
 * Usage:
 *   node scripts/cleanupLegacyCollectionFields.js              # Dry run (default)
 *   node scripts/cleanupLegacyCollectionFields.js --apply      # Apply changes
 *   node scripts/cleanupLegacyCollectionFields.js --db=tenant_xyz --apply
 */

import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import initTenantModels from '../models/tenantModels/index.js';
import { generateBookingId, encodeUrl } from '../utils/generateId.js';

const APPLY = process.argv.includes('--apply');
const dbArg = process.argv.find((arg) => arg.startsWith('--db='));
const TARGET_DB = dbArg ? dbArg.split('=')[1].trim() : null;
const ENC_PREFIX = 'enc:gcm:';

const isPlainUrl = (val) => typeof val === 'string' && val.trim() !== '' && !val.startsWith(ENC_PREFIX);

const processDatabase = async (conn, dbName) => {
  initTenantModels(conn);
  const Booking = conn.model('Booking');
  const User = conn.model('User');
  const GuestHouse = conn.model('GuestHouse');

  console.log(`\n=== Processing DB: ${dbName} (${APPLY ? 'APPLY' : 'DRY RUN'}) ===`);

  // 1. Users: drop bookingIds, totalBookings, lastBookingAt
  const usersToClean = await User.countDocuments({
    $or: [
      { bookingIds: { $exists: true } },
      { totalBookings: { $exists: true } },
      { lastBookingAt: { $exists: true } },
    ],
  });
  console.log(`Users with deprecated fields: ${usersToClean}`);
  if (APPLY && usersToClean > 0) {
    await User.collection.updateMany(
      {},
      { $unset: { bookingIds: '', totalBookings: '', lastBookingAt: '' } }
    );
  }

  // 2. Bookings: drop bookingSource
  const bookingsWithSource = await Booking.collection.countDocuments({
    bookingSource: { $exists: true },
  });
  console.log(`Bookings with deprecated bookingSource: ${bookingsWithSource}`);
  if (APPLY && bookingsWithSource > 0) {
    await Booking.collection.updateMany({}, { $unset: { bookingSource: '' } });
  }

  // 3. Bookings: backfill missing bookingId & encrypt plain-text media URLs
  const bookingCursor = Booking.collection.find({
    $or: [
      { bookingId: { $in: [null, ''] } },
      { bookingId: { $exists: false } },
      { verificationImage: { $type: 'string', $not: /^enc:gcm:/ } },
      { 'familyMembers.verificationImage': { $type: 'string', $not: /^enc:gcm:/ } },
      { 'guests.document.url': { $type: 'string', $not: /^enc:gcm:/ } },
    ],
  });

  let bookingsBackfilled = 0;
  let bookingsEncrypted = 0;
  for await (const doc of bookingCursor) {
    const $set = {};

    if (!doc.bookingId) {
      $set.bookingId = await generateBookingId(conn, { date: doc.createdAt || new Date() });
      bookingsBackfilled += 1;
    }

    let mediaChanged = false;
    if (isPlainUrl(doc.verificationImage)) {
      $set.verificationImage = encodeUrl(doc.verificationImage);
      mediaChanged = true;
    }

    if (Array.isArray(doc.familyMembers)) {
      const nextFamily = doc.familyMembers.map((m) => {
        if (m && isPlainUrl(m.verificationImage)) {
          mediaChanged = true;
          return { ...m, verificationImage: encodeUrl(m.verificationImage) };
        }
        return m;
      });
      if (mediaChanged) $set.familyMembers = nextFamily;
    }

    if (Array.isArray(doc.guests)) {
      let guestsChanged = false;
      const nextGuests = doc.guests.map((g) => {
        if (g?.document && isPlainUrl(g.document.url)) {
          guestsChanged = true;
          mediaChanged = true;
          return { ...g, document: { ...g.document, url: encodeUrl(g.document.url) } };
        }
        return g;
      });
      if (guestsChanged) $set.guests = nextGuests;
    }

    if (mediaChanged) bookingsEncrypted += 1;

    if (APPLY && Object.keys($set).length > 0) {
      await Booking.collection.updateOne({ _id: doc._id }, { $set });
    }
  }
  console.log(`Bookings missing bookingId: ${bookingsBackfilled} | needing URL encoding: ${bookingsEncrypted}`);

  // 4. GuestHouses: encrypt plain-text image URLs
  const ghCursor = GuestHouse.collection.find({
    image: { $type: 'string', $not: /^enc:gcm:/ },
  });
  let ghEncrypted = 0;
  for await (const gh of ghCursor) {
    if (isPlainUrl(gh.image)) {
      ghEncrypted += 1;
      if (APPLY) {
        await GuestHouse.collection.updateOne(
          { _id: gh._id },
          { $set: { image: encodeUrl(gh.image) } }
        );
      }
    }
  }
  console.log(`GuestHouses needing image encoding: ${ghEncrypted}`);
};

const run = async () => {
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!mongoUri) {
    throw new Error('MONGODB_URI is not set in backend/.env.');
  }

  await mongoose.connect(mongoUri);
  try {
    if (TARGET_DB) {
      const tenantConn = mongoose.connection.useDb(TARGET_DB, { useCache: true });
      await processDatabase(tenantConn, TARGET_DB);
    } else {
      const adminDb = mongoose.connection.db.admin();
      const { databases } = await adminDb.listDatabases();
      const dbNames = databases
        .map((d) => d.name)
        .filter((name) => !['admin', 'local', 'config'].includes(name));

      for (const name of dbNames) {
        const tenantConn = mongoose.connection.useDb(name, { useCache: true });
        await processDatabase(tenantConn, name);
      }
    }
    console.log(`\nDone (${APPLY ? 'CHANGES APPLIED' : 'DRY RUN - pass --apply to write changes'}).`);
  } finally {
    await mongoose.disconnect();
  }
};

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
