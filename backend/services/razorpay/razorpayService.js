import Razorpay from 'razorpay';
import crypto from 'crypto';
import { decrypt } from '../../utils/encryption.js';

export const decryptRazorpayConfig = (cfg = {}) => ({
  keyId: decrypt(cfg?.keyId) || null,
  keySecret: decrypt(cfg?.keySecret) || null,
  webhookSecret: decrypt(cfg?.webhookSecret) || null,
});

/**
 * Resolves Razorpay credentials for a booking's sub-hotel:
 * 1. If the sub-hotel (GuestHouse) has its own enabled Razorpay keys, use them directly.
 * 2. Otherwise fall back to the organization's default Razorpay account (Tenant.config.razorpay).
 */
export const resolveRazorpayKeys = ({ tenantRecord, guestHouse }) => {
  const hotelCfg = guestHouse?.razorpay;
  if (hotelCfg?.enabled && hotelCfg?.keyId && hotelCfg?.keySecret) {
    const decrypted = decryptRazorpayConfig(hotelCfg);
    if (decrypted.keyId && decrypted.keySecret) {
      return { ...decrypted, source: 'hotel' };
    }
  }

  const orgDecrypted = decryptRazorpayConfig(tenantRecord?.config?.razorpay);
  if (orgDecrypted.keyId && orgDecrypted.keySecret) {
    return { ...orgDecrypted, source: 'organization' };
  }

  throw new Error('Razorpay API keys are not configured for this hotel or organization.');
};

export const createRazorpayClient = ({ keyId, keySecret }) => {
  if (!keyId || !keySecret) {
    throw new Error('Razorpay Key ID and Key Secret are required.');
  }
  return new Razorpay({ key_id: keyId, key_secret: keySecret });
};

export const verifyPaymentSignature = ({ orderId, paymentId, signature, keySecret }) => {
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const bufExpected = Buffer.from(expected, 'utf8');
  const bufActual = Buffer.from(String(signature || ''), 'utf8');
  if (bufExpected.length !== bufActual.length) return false;
  return crypto.timingSafeEqual(bufExpected, bufActual);
};

export const verifyWebhookSignature = ({ rawBody, signature, webhookSecret }) => {
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');

  const bufExpected = Buffer.from(expected, 'utf8');
  const bufActual = Buffer.from(String(signature || ''), 'utf8');
  if (bufExpected.length !== bufActual.length) return false;
  return crypto.timingSafeEqual(bufExpected, bufActual);
};
