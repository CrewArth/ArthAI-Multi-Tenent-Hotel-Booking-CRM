import express from 'express';
import multer from 'multer';
import { authenticateSa } from '../middlewares/saAuth.js';
import {
  uploadCentralDoc,
  listCentralDocs,
  deleteCentralDoc,
  reindexCentralDoc,
} from '../controllers/centralKbController.js';

const maxMb = Number(process.env.AI_KB_MAX_FILE_MB) || 15;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxMb * 1024 * 1024 },
});

const router = express.Router();
router.use(authenticateSa);

router.post('/upload', upload.single('file'), uploadCentralDoc);
router.post('/list', listCentralDocs);
router.post('/delete', deleteCentralDoc);
router.post('/reindex', reindexCentralDoc);

export default router;
