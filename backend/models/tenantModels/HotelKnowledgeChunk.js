import mongoose from 'mongoose';

const hotelKnowledgeChunkSchema = new mongoose.Schema({
  docId: { type: String, required: true, index: true },
  guestHouseId: { type: String, default: null, index: true },
  fileName: { type: String, required: true },
  chunkIndex: { type: Number, required: true },
  content: { type: String, required: true },
  metadata: {
    page: { type: Number, default: null },
    sheet: { type: String, default: null },
  },
  embedding: { type: [Number], required: true },
}, { timestamps: true, collection: 'hotel_knowledge_chunks' });

hotelKnowledgeChunkSchema.index({ docId: 1, chunkIndex: 1 });

export default hotelKnowledgeChunkSchema;
