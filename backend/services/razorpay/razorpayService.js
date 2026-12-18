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

const toDateFromUnix = (unixSeconds) => (
  unixSeconds ? new Date(Number(unixSeconds) * 1000) : null
);

/**
 * Extracts structured fields from a Razorpay Order API response.
 */
export const extractOrderFields = (order = {}) => ({
  receipt: order.receipt || null,
  orderStatus: order.status || 'created',
  orderAttempts: Number(order.attempts) || 0,
  offerId: order.offer_id || null,
  orderCreatedAt: toDateFromUnix(order.created_at),
  rawOrderResponse: order,
});

/**
 * Extracts structured fields from a Razorpay Payment entity (from payments.fetch or webhook).
 */
export const extractPaymentFields = (payment = {}) => {
  if (!payment || typeof payment !== 'object') return {};

  const card = payment.card && typeof payment.card === 'object'
    ? {
        id: payment.card.id || null,
        entity: payment.card.entity || null,
        name: payment.card.name || null,
        last4: payment.card.last4 || null,
        network: payment.card.network || null,
        type: payment.card.type || null,
        issuer: payment.card.issuer || null,
        international: Boolean(payment.card.international),
        emi: Boolean(payment.card.emi),
        sub_type: payment.card.sub_type || null,
      }
    : undefined;

  const fields = {
    paymentId: payment.id || null,
    razorpayInvoiceId: payment.invoice_id || null,
    razorpayPaymentStatus: payment.status || null,
    captured: Boolean(payment.captured),
    international: Boolean(payment.international),
    method: payment.method || null,
    bank: payment.bank || null,
    wallet: payment.wallet || null,
    vpa: payment.vpa || null,
    cardId: payment.card_id || payment.card?.id || null,
    ...(card ? { card } : {}),
    acquirerData: payment.acquirer_data || null,
    payerEmail: payment.email || null,
    payerContact: payment.contact || null,
    description: payment.description || null,
    feePaise: Number(payment.fee) || 0,
    taxPaise: Number(payment.tax) || 0,
    paymentCreatedAt: toDateFromUnix(payment.created_at),
    amountRefundedPaise: Number(payment.amount_refunded) || 0,
    refundStatus: payment.refund_status || null,
    errorCode: payment.error_code || null,
    errorDescription: payment.error_description || null,
    errorSource: payment.error_source || null,
    errorStep: payment.error_step || null,
    errorReason: payment.error_reason || null,
    rawPaymentResponse: payment,
  };

  return fields;
};

/**
 * Builds a compact gateway summary object to attach to the Payment ledger record.
 */
export const buildPaymentGatewaySummary = (tx = {}) => ({
  method: tx.method || null,
  bank: tx.bank || null,
  wallet: tx.wallet || null,
  vpa: tx.vpa || null,
  cardId: tx.cardId || null,
  cardLast4: tx.card?.last4 || null,
  cardNetwork: tx.card?.network || null,
  cardType: tx.card?.type || null,
  acquirerData: tx.acquirerData || null,
  feePaise: tx.feePaise || 0,
  taxPaise: tx.taxPaise || 0,
  payerEmail: tx.payerEmail || null,
  payerContact: tx.payerContact || null,
  captured: Boolean(tx.captured),
  paymentCreatedAt: tx.paymentCreatedAt || null,
});
