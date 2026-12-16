import mongoose from 'mongoose';

const centralKnowledgeDocSchema = new mongoose.Schema({
  docId: { type: String, required: true, unique: true, index: true },
  title: { type: String, required: true, trim: true },
  fileName: { type: String, required: true, trim: true },
  mimeType: { type: String, required: true },
  fileExt: { type: String, required: true, lowercase: true },
  category: {
    type: String,
    enum: ['general', 'booking', 'billing', 'inventory', 'admin'],
    default: 'general',
    index: true,
  },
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
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'SaUser', default: null },
}, { timestamps: true, collection: 'central_knowledge_docs' });

export default centralKnowledgeDocSchema;
