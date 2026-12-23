import mongoose from 'mongoose';
import { encodeUrl, decodeUrl } from '../../utils/generateId.js';

const guestHouseSchema = new mongoose.Schema({
  guestHouseId: { type: String, unique: true, required: true },

  guestHouseName: { type: String, required: true, unique: true },

  location: {
    city: { type: String, required: true },
    state: { type: String, required: true }
  },

  image: { type: String, set: encodeUrl, get: decodeUrl },
  
  description: { type: String },

  maintenance: { type: Boolean, default: false },

  dynamicPricing: { type: Boolean, default: false },

  sendEmail: { type: Boolean, default: true },

  sendWhatsapp: { type: Boolean, default: false },

  razorpay: {
    enabled: { type: Boolean, default: false },
    keyId: { type: String, default: null },
    keySecret: { type: String, default: null },
    webhookSecret: { type: String, default: null },
  },
}, { timestamps: true, toJSON: { getters: true }, toObject: { getters: true } });

guestHouseSchema.index({ maintenance: 1 });

export default guestHouseSchema;
