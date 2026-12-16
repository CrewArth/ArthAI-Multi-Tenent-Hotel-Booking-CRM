import mongoose from 'mongoose';

const gatewayTransactionSchema = new mongoose.Schema({
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
  guestHouseId: { type: String, required: true, index: true },
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },
  provider: { type: String, default: 'razorpay' },
  orderId: { type: String, required: true, unique: true, index: true },
  paymentId: { type: String, default: null, index: true },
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
  signatureVerified: { type: Boolean, default: false },
  paymentMethod: { type: String, default: 'Online (Razorpay)' },
  notes: { type: Object, default: {} },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true, collection: 'gateway_transactions' });

export default gatewayTransactionSchema;
