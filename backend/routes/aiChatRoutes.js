import express from 'express';
import rateLimit from 'express-rate-limit';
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
  keyGenerator: (req) => String(req.user?._id || req.userInfo?.userId || req.userInfo?.id || req.ip),
  message: { message: 'Too many chat requests. Please wait a minute and try again.' },
});

const router = express.Router();

router.use(authenticate, checkAiChatbotEnabled);

router.post('/chat', chatLimiter, sendChatMessage);
router.post('/sessions', listChatSessions);
router.post('/history', getChatHistory);
router.post('/delete-session', deleteChatSession);

export default router;
