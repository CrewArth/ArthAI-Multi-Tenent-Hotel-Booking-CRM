import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { loginUser, verifyUserPassword } from '../controller/authController.js';

const createMockResponse = () => ({
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

test('verifyUserPassword handles null, undefined, and non-string stored hashes without throwing', async () => {
  assert.deepEqual(await verifyUserPassword('secret123', null), {
    ok: false,
    reason: 'NO_PASSWORD_SET',
  });
  assert.deepEqual(await verifyUserPassword('secret123', undefined), {
    ok: false,
    reason: 'NO_PASSWORD_SET',
  });
  assert.deepEqual(await verifyUserPassword('secret123', {}), {
    ok: false,
    reason: 'NO_PASSWORD_SET',
  });
  assert.deepEqual(await verifyUserPassword('secret123', '   '), {
    ok: false,
    reason: 'NO_PASSWORD_SET',
  });
});

test('verifyUserPassword handles missing or non-string plain password', async () => {
  assert.deepEqual(await verifyUserPassword('', 'hash'), {
    ok: false,
    reason: 'MISSING_INPUT',
  });
  assert.deepEqual(await verifyUserPassword({ raw: 'x' }, 'hash'), {
    ok: false,
    reason: 'MISSING_INPUT',
  });
});

test('verifyUserPassword verifies valid bcrypt hashes accurately', async () => {
  const hash = await bcrypt.hash('CorrectHorseBatteryStaple', 4);

  assert.deepEqual(await verifyUserPassword('CorrectHorseBatteryStaple', hash), {
    ok: true,
  });
  assert.deepEqual(await verifyUserPassword('WrongPassword', hash), {
    ok: false,
    reason: 'MISMATCH',
  });
});

test('loginUser rejects non-string email or password with 400', async () => {
  const res = createMockResponse();
  await loginUser({ body: { email: { $ne: null }, password: 'secret' } }, res);
  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, { message: 'Email and password are required' });

  const res2 = createMockResponse();
  await loginUser({ body: { email: 'user@example.com', password: { bad: true } } }, res2);
  assert.equal(res2.statusCode, 400);
  assert.deepEqual(res2.body, { message: 'Email and password are required' });
});
