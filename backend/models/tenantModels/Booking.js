import mongoose from "mongoose";
import { encodeUrl, decodeUrl } from "../../utils/generateId.js";

const bookingSchema = new mongoose.Schema(
  {
    bookingId: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    guestHouseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "GuestHouse",
      required: true,
    },
    roomIds: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Room',
      required: true,
    }],
    bedId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Bed",
    },
    bedIds: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: "Bed",
    }],
    checkIn: {
      type: Date,
      required: true,
    },
    checkOut: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: ["pending", "approved", "confirmed", "checked-in", "checked-out", "cancelled", "rejected"],
      default: "pending",
    },
    verificationImage: { type: String, set: encodeUrl, get: decodeUrl },
    familyMembers: [
      {
        name: { type: String, trim: true },
        relation: { type: String, trim: true },
        age: { type: Number, min: 0 },
        verificationImage: { type: String, set: encodeUrl, get: decodeUrl },
      },
    ],
    guests: [
      {
        role: {
          type: String,
          enum: ["PRIMARY", "FAMILY_MEMBER"],
          default: "PRIMARY",
          required: true,
        },
        name: { type: String, required: true, trim: true },
        relation: { type: String, trim: true },
        age: { type: Number, min: 0 },
        document: {
          label: { type: String, trim: true },
          url: { type: String, set: encodeUrl, get: decodeUrl },
          uploadedVia: { type: String, enum: ["manual", "qr"], default: "manual" },
          uploadedAt: { type: Date },
        },
      },
    ],
    captureSession: {
      sessionId: { type: String },
      active: { type: Boolean, default: false },
      issuedAt: { type: Date },
      expiresAt: { type: Date },
      issuedBy: {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        email: { type: String },
        name: { type: String },
      },
    },
    specialRequests: { type: String },
    isCheckedOut: { type: Boolean, default: false },
  },
  { timestamps: true, toJSON: { getters: true }, toObject: { getters: true } },
);

bookingSchema.index({ bedId: 1, status: 1, checkIn: 1, checkOut: 1 });
bookingSchema.index({ bedIds: 1, status: 1, checkIn: 1, checkOut: 1 });
bookingSchema.index({ userId: 1, createdAt: -1 });
bookingSchema.index({ guestHouseId: 1, createdAt: -1 });
bookingSchema.index({ status: 1, createdAt: -1 });
bookingSchema.index({ guestHouseId: 1, status: 1, createdAt: -1 });
bookingSchema.index({ status: 1, checkIn: 1 });
bookingSchema.index({ guestHouseId: 1, status: 1, checkOut: 1 });
bookingSchema.index({ status: 1, checkOut: 1 });
bookingSchema.index({ createdAt: -1 });
bookingSchema.index({ checkOut: 1, checkIn: 1 });
bookingSchema.index({ guestHouseId: 1, checkOut: 1, checkIn: 1 });

export default bookingSchema;
