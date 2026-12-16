import mongoose from 'mongoose';

const hotelKnowledgeDocSchema = new mongoose.Schema({
  docId: { type: String, required: true, unique: true, index: true },
  guestHouseId: { type: String, default: null, index: true },
  title: { type: String, required: true, trim: true },
  fileName: { type: String, required: true, trim: true },
  mimeType: { type: String, required: true },
  fileExt: { type: String, required: true, lowercase: true },
  originalSize: { type: Number, required: true },
  compressedSize: { type: Number, default: 0 },
  s3Key: { type: String, default: '' },
  s3Bucket: { type: String, default: '' },
  storageType: { type: String, enum: ['s3', 'local'], default: 's3' },
  chunkCount: { type: Number, default: 0 },
  status: {
    type: String,
    enum: ['processing', 'indexed', 'failed'],
    default: 'processing',
    index: true,
  },
  errorMessage: { type: String, default: '' },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true, collection: 'hotel_knowledge_docs' });

export default hotelKnowledgeDocSchema;
