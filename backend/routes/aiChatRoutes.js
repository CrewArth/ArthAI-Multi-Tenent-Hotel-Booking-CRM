import express from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { authenticate } from '../middlewares/auth.js';
import { checkAiChatbotEnabled } from '../middlewares/aiChatbotMiddleware.js';
import {
  sendChatMessage,
  listChatSessions,
  getChatHistory,
  deleteChatSession,
} from '../controller/aiChatController.js';

const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  keyGenerator: (req) => {
    const userId = req.user?._id || req.userInfo?.userId || req.userInfo?.id;
    return userId ? String(userId) : ipKeyGenerator(req.ip || '');
  },
  message: { message: 'Too many chat requests. Please wait a minute and try again.' },
});

const router = express.Router();

router.use(authenticate, checkAiChatbotEnabled);

router.post('/chat', chatLimiter, sendChatMessage);
router.post('/sessions', listChatSessions);
router.post('/history', getChatHistory);
router.post('/delete-session', deleteChatSession);

export default router;
