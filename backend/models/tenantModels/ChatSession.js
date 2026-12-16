import mongoose from 'mongoose';

const chatSessionSchema = new mongoose.Schema({
  sessionId: { type: String, required: true, unique: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  userRole: { type: String, required: true },
  guestHouseId: { type: String, default: null },
  title: { type: String, default: 'New Conversation', trim: true },
  lastMessageAt: { type: Date, default: Date.now, index: true },
}, { timestamps: true, collection: 'chat_sessions' });

export default chatSessionSchema;
