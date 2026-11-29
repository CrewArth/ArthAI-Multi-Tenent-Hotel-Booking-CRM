import assert from 'node:assert/strict';
import test from 'node:test';
import { 
  assignedHotelId, 
  buildAdminCredentialEmail, 
  normalizeCredentialUsername, 
  resolveCredentialHotel,
  generateSecurePassword,
  generateHotelScopedCredentials 
} from '../utils/adminCredentials.js';

test('generates a credential email from username and hotel name', () => {
  assert.equal(buildAdminCredentialEmail(' CRMHotel ', 'Neu Vera'), 'crmhotel@neuvera.in');
  assert.equal(buildAdminCredentialEmail('frontdesk2', 'Hôtel 21'), 'frontdesk2@hotel21.in');
});

test('rejects invalid credential usernames and hotel names', () => {
  assert.equal(normalizeCredentialUsername('  Admin01  '), 'admin01');
  assert.equal(buildAdminCredentialEmail('1admin', 'Neu Vera'), null);
  assert.equal(buildAdminCredentialEmail('ab', 'Neu Vera'), null);
  assert.equal(buildAdminCredentialEmail('admin', '***'), null);
});

test('resolves hotel assignments safely for super and hotel admins', async () => {
  assert.equal(assignedHotelId({ role: 'SUPER_ADMIN', assignedGuestHouseId: null }), null);
  assert.equal(assignedHotelId({ assignedGuestHouseId: 'hotel-1' }), 'hotel-1');
  assert.equal(assignedHotelId({ assignedGuestHouseId: { guestHouseId: 'hotel-2' } }), 'hotel-2');

  let hotelLookup;
  const GuestHouse = { findOne: async (query) => { hotelLookup = query; return null; } };
  await resolveCredentialHotel(GuestHouse, 'hotel-1');
  assert.deepEqual(hotelLookup, { $or: [{ guestHouseId: 'hotel-1' }] });
});

test('generates secure password of requested length', () => {
  const pwd = generateSecurePassword(14);
  assert.equal(typeof pwd, 'string');
  assert.equal(pwd.length, 14);
});

test('generates hotel-scoped credentials for new property without role prefixes', async () => {
  const creds = await generateHotelScopedCredentials('Taj Palace');
  assert.ok(creds.hotelAdmin);
  assert.ok(creds.admin);
  assert.equal(creds.hotelAdmin.role, 'HOTEL_ADMIN');
  assert.equal(creds.admin.role, 'ADMIN');
  assert.equal(creds.hotelAdmin.username, 'admin');
  assert.equal(creds.admin.username, 'admin1');
  assert.equal(creds.hotelAdmin.email, 'admin@tajpalace.in');
  assert.equal(creds.admin.email, 'admin1@tajpalace.in');
  assert.equal(creds.hotelAdmin.password.length, 12);
  assert.equal(creds.admin.password.length, 12);
});

test('appends incrementing numeric suffixes when hotel credential emails already exist', async () => {
  const existingEmails = new Set(['admin@tajpalace.in', 'admin1@tajpalace.in']);
  const mockUser = {
    exists: async ({ email }) => existingEmails.has(email),
  };

  const creds = await generateHotelScopedCredentials('Taj Palace', mockUser);
  assert.equal(creds.hotelAdmin.username, 'admin2');
  assert.equal(creds.hotelAdmin.email, 'admin2@tajpalace.in');
  assert.equal(creds.admin.username, 'admin3');
  assert.equal(creds.admin.email, 'admin3@tajpalace.in');

  const secondHotelCreds = await generateHotelScopedCredentials('Oberoi Grand', mockUser);
  assert.equal(secondHotelCreds.hotelAdmin.email, 'admin@oberoigrand.in');
  assert.equal(secondHotelCreds.admin.email, 'admin1@oberoigrand.in');
});

test('respects external isEmailTaken callback when checking central directory', async () => {
  const creds = await generateHotelScopedCredentials('Taj Palace', null, {
    isEmailTaken: async (email) => email === 'admin@tajpalace.in',
  });
  assert.equal(creds.hotelAdmin.email, 'admin1@tajpalace.in');
  assert.equal(creds.admin.email, 'admin2@tajpalace.in');
});
