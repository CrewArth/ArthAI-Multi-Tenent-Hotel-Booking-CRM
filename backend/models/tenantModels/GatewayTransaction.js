import mongoose from 'mongoose';

const gatewayTransactionSchema = new mongoose.Schema({
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
  guestHouseId: { type: String, required: true, index: true },
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },
  paymentRecordId: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', default: null },
  provider: { type: String, default: 'razorpay' },

  orderId: { type: String, required: true, unique: true, index: true },
  receipt: { type: String, default: null, index: true },
  orderStatus: { type: String, default: 'created' },
  orderAttempts: { type: Number, default: 0 },
  offerId: { type: String, default: null },
  orderCreatedAt: { type: Date, default: null },
  keyId: { type: String, default: null },
  keySource: { type: String, enum: ['hotel', 'organization', null], default: null },

  // Razorpay Payment & Signature fields
  paymentId: { type: String, default: null, index: true },
  razorpaySignature: { type: String, default: null },
  signatureVerified: { type: Boolean, default: false },
  razorpayInvoiceId: { type: String, default: null },
  razorpayPaymentStatus: { type: String, default: null },
  captured: { type: Boolean, default: false },
  international: { type: Boolean, default: false },
  method: { type: String, default: null, index: true },
  bank: { type: String, default: null },
  wallet: { type: String, default: null },
  vpa: { type: String, default: null },
  cardId: { type: String, default: null },
  card: {
    id: { type: String, default: null },
    entity: { type: String, default: null },
    name: { type: String, default: null },
    last4: { type: String, default: null },
    network: { type: String, default: null },
    type: { type: String, default: null },
    issuer: { type: String, default: null },
    international: { type: Boolean, default: false },
    emi: { type: Boolean, default: false },
    sub_type: { type: String, default: null },
  },
  acquirerData: { type: Object, default: null },
  payerEmail: { type: String, default: null },
  payerContact: { type: String, default: null },
  description: { type: String, default: null },
  feePaise: { type: Number, default: 0 },
  taxPaise: { type: Number, default: 0 },
  paymentCreatedAt: { type: Date, default: null },
  verifiedAt: { type: Date, default: null },

  // Route / Transfer fields
  transferId: { type: String, default: null },
  linkedAccountId: { type: String, default: null },
  amount: { type: Number, required: true },
  amountPaise: { type: Number, required: true },
  routedAmountPaise: { type: Number, default: 0 },
  platformRetainedPaise: { type: Number, default: 0 },
  currency: { type: String, default: 'INR' },
  status: {
    type: String,
    enum: ['created', 'paid', 'failed', 'refunded'],
    default: 'created',
    index: true,
  },
  transferStatus: {
    type: String,
    enum: ['none', 'pending', 'processed', 'settled', 'failed', 'reversed'],
    default: 'none',
  },
  paymentMethod: { type: String, default: 'Online (Razorpay)' },

  // Refund fields
  refundId: { type: String, default: null, index: true },
  amountRefundedPaise: { type: Number, default: 0 },
  refundStatus: { type: String, default: null },
  refundedAt: { type: Date, default: null },

  // Failure / Error fields
  errorCode: { type: String, default: null },
  errorDescription: { type: String, default: null },
  errorSource: { type: String, default: null },
  errorStep: { type: String, default: null },
  errorReason: { type: String, default: null },
  failedAt: { type: Date, default: null },

  // Webhook & Raw Audit Payloads
  lastWebhookEventId: { type: String, default: null },
  lastWebhookEvent: { type: String, default: null },
  webhookEvents: [{
    eventId: { type: String, default: null },
    event: { type: String, default: null },
    receivedAt: { type: Date, default: Date.now },
  }],
  rawOrderResponse: { type: Object, default: null },
  rawPaymentResponse: { type: Object, default: null },
  rawWebhookPayload: { type: Object, default: null },

  notes: { type: Object, default: {} },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true, collection: 'gateway_transactions' });

export default gatewayTransactionSchema;
