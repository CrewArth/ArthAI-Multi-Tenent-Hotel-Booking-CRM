import mongoose from 'mongoose';

const chatMessageSchema = new mongoose.Schema({
  sessionId: { type: String, required: true, index: true },
  role: { type: String, enum: ['user', 'assistant'], required: true },
  content: { type: String, required: true },
  sources: [{
    type: { type: String },
    name: { type: String },
  }],
  toolsUsed: [{ type: String }],
}, { timestamps: true, collection: 'chat_messages' });

chatMessageSchema.index({ sessionId: 1, createdAt: 1 });

export default chatMessageSchema;
