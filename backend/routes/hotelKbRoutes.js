import express from 'express';
import multer from 'multer';
import { authenticate, authorize } from '../middlewares/auth.js';
import { checkAiChatbotEnabled } from '../middlewares/aiChatbotMiddleware.js';
import {
  uploadHotelDoc,
  listHotelDocs,
  deleteHotelDoc,
  reindexHotelDoc,
} from '../controller/hotelKbController.js';

const maxMb = Number(process.env.AI_KB_MAX_FILE_MB) || 15;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxMb * 1024 * 1024 },
});

const router = express.Router();

router.use(authenticate, authorize('SUPER_ADMIN'), checkAiChatbotEnabled);

router.post('/upload', upload.single('file'), uploadHotelDoc);
router.post('/list', listHotelDocs);
router.post('/delete', deleteHotelDoc);
router.post('/reindex', reindexHotelDoc);

export default router;
