import mongoose from 'mongoose';

const centralKnowledgeChunkSchema = new mongoose.Schema({
  docId: { type: String, required: true, index: true },
  fileName: { type: String, required: true },
  category: { type: String, default: 'general' },
  chunkIndex: { type: Number, required: true },
  content: { type: String, required: true },
  metadata: {
    page: { type: Number, default: null },
    sheet: { type: String, default: null },
  },
  embedding: { type: [Number], required: true },
}, { timestamps: true, collection: 'central_knowledge_chunks' });

centralKnowledgeChunkSchema.index({ docId: 1, chunkIndex: 1 });

export default centralKnowledgeChunkSchema;
