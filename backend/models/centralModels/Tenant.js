import mongoose from 'mongoose';

const tenantSchema = new mongoose.Schema({
  tenantId: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  name: {
    type: String,
    required: true,
    trim: true,
  },
  dbName: {
    type: String,
    required: true,
    unique: true,
    trim: true,
  },
  isActive: {
    type: Boolean,
    default: true,
  },
  plan: {
    type: String,
    default: 'pro',
    lowercase: true,
    trim: true,
  },
  expiryDate: {
    type: Date,
    default: null,
  },
  config: {
    s3: {
      key: { type: String, default: null },
      secretKey: { type: String, default: null },
      bucket_name: { type: String, default: null },
      region: { type: String, default: null },
    },
    s3BucketName: { type: String, default: null },
    s3Region: { type: String, default: null },
    siteName: { type: String, default: null },
    logoUrl: { type: String, default: null },
    primaryColor: { type: String, default: null },
    customDomain: { type: String, default: null },
    whatsapp_enabled: { type: Boolean, default: true },
    ai_chatbot_enabled: { type: Boolean, default: false },
    online_payment_enabled: { type: Boolean, default: false },
    razorpay: {
      keyId: { type: String, default: null },
      keySecret: { type: String, default: null },
      webhookSecret: { type: String, default: null },
      routeEnabled: { type: Boolean, default: true },
    },
  },
  owner: {
    name: { type: String },
    email: { type: String },
    phone: { type: String },
  },
  credentials: {
    superAdminEmail: { type: String },
    hotelAdminEmail: { type: String },
    adminEmail: { type: String },
    superAdminPassword: { type: String },
    hotelAdminPassword: { type: String },
    adminPassword: { type: String },
  },
  personalDetails: {
    fullName: { type: String },
    signature: { type: String },
    phone1: { type: String },
    phone2: { type: String },
    email1: { type: String },
    email2: { type: String },
    legalDocNumber: { type: String },
    residentialAddress: { type: String },
    businessAddress: { type: String },
    govtIdProof: { type: String },
  },
  hotelDetails: {
    legalPropertyName: { type: String },
    hotelName: { type: String },
    propertyType: { 
      type: String, 
      enum: ['Guest House', 'Hotel', 'Palace', 'Stay House'],
      default: 'Hotel'
    },
    hotelLogo: { type: String },
  },
  legalCompliance: {
    gstCertificate: { type: String },
    panCardPhoto: { type: String },
    shopLicencePhoto: { type: String },
    fireSafetyNoc: { type: String },
  },
}, { timestamps: true });

export default tenantSchema;
