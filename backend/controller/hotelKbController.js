import { v4 as uuidv4 } from 'uuid';
import { extractDocumentSegments, getFileExtension, isSupportedDocument } from '../utils/docParser.js';
import { chunkSegments, generateEmbeddings } from '../utils/aiEmbedder.js';
import {
  uploadCompressedTenantDoc,
  getCompressedTenantDoc,
  deleteCompressedTenantDoc,
} from '../utils/kbCompressionS3.js';
import { logAction } from '../utils/auditLogger.js';

/**
 * POST /api/ai-kb/upload
 */
export const uploadHotelDoc = async (req, res) => {
  const file = req.file;
  if (!file) {
    return res.status(400).json({ message: 'Please upload a document file.' });
  }
  if (!isSupportedDocument(file.originalname)) {
    return res.status(400).json({ message: 'Unsupported file type. Allowed: PDF, DOCX, XLSX, XLS, CSV, TXT, MD.' });
  }

  const { HotelKnowledgeDoc, HotelKnowledgeChunk } = req.tenantModels;
  const docId = uuidv4();
  const fileExt = getFileExtension(file.originalname);
  const title = String(req.body?.title || file.originalname).trim();
  const guestHouseId = req.body?.guestHouseId && req.body.guestHouseId !== 'all'
    ? String(req.body.guestHouseId).trim()
    : null;
  const tenantId = req.tenantRecord?.tenantId || req.tenantDb?.name || 'default';

  const doc = await HotelKnowledgeDoc.create({
    docId,
    guestHouseId,
    title,
    fileName: file.originalname,
    mimeType: file.mimetype || 'application/octet-stream',
    fileExt,
    originalSize: file.size,
    status: 'processing',
    uploadedBy: req.user?._id || req.userInfo?.userId || req.userInfo?.id || null,
  });

  try {
    const segments = await extractDocumentSegments(file.buffer, file.originalname);
    const chunks = chunkSegments(segments);
    const embeddings = await generateEmbeddings(chunks.map((c) => c.content));

    const s3Key = `ai-kb/${tenantId}/${docId}/${file.originalname}.gz`;
    const storageResult = await uploadCompressedTenantDoc(
      s3Key,
      file.buffer,
      file.mimetype,
      req.tenantRecord
    );

    const chunkDocs = chunks.map((chunk, idx) => ({
      docId,
      guestHouseId,
      fileName: file.originalname,
      chunkIndex: chunk.chunkIndex,
      content: chunk.content,
      metadata: chunk.metadata,
      embedding: embeddings[idx],
    }));

    if (chunkDocs.length) {
      await HotelKnowledgeChunk.insertMany(chunkDocs);
    }

    doc.compressedSize = storageResult.compressedSize;
    doc.s3Key = storageResult.s3Key;
    doc.s3Bucket = storageResult.s3Bucket;
    doc.storageType = storageResult.storageType;
    doc.chunkCount = chunkDocs.length;
    doc.status = 'indexed';
    await doc.save();

    await logAction({
      tenantDb: req.tenantDb,
      userId: req.user?._id || req.userInfo?.userId || req.userInfo?.id,
      action: 'AI_KB_UPLOAD',
      details: `Uploaded & indexed KB document "${title}" (${docId})`,
      req,
    }).catch(() => {});

    return res.status(201).json({
      message: 'Hotel knowledge document compressed, stored in S3, and indexed.',
      document: doc,
    });
  } catch (error) {
    doc.status = 'failed';
    doc.errorMessage = error.message || 'Ingestion failed';
    await doc.save();
    return res.status(422).json({
      message: error.message || 'Failed to process document',
      document: doc,
    });
  }
};

/**
 * POST /api/ai-kb/list
 */
export const listHotelDocs = async (req, res) => {
  try {
    const { HotelKnowledgeDoc } = req.tenantModels;
    const page = Math.max(1, parseInt(req.body?.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.body?.limit, 10) || 10));
    const search = String(req.body?.search || '').trim();
    const guestHouseId = String(req.body?.guestHouseId || '').trim();

    const filter = {};
    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { fileName: { $regex: search, $options: 'i' } },
      ];
    }
    if (guestHouseId && guestHouseId !== 'all') {
      filter.guestHouseId = guestHouseId;
    }

    const [docs, total] = await Promise.all([
      HotelKnowledgeDoc.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      HotelKnowledgeDoc.countDocuments(filter),
    ]);

    return res.json({
      docs,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error('[Hotel KB List Error]:', error);
    return res.status(500).json({ message: 'Failed to list hotel knowledge documents' });
  }
};

/**
 * POST /api/ai-kb/delete
 */
export const deleteHotelDoc = async (req, res) => {
  try {
    const { docId } = req.body || {};
    if (!docId) return res.status(400).json({ message: 'docId is required' });

    const { HotelKnowledgeDoc, HotelKnowledgeChunk } = req.tenantModels;
    const doc = await HotelKnowledgeDoc.findOne({ docId });
    if (!doc) return res.status(404).json({ message: 'Document not found' });

    try {
      await deleteCompressedTenantDoc(doc.s3Key, doc.storageType, req.tenantRecord);
    } catch (s3Err) {
      console.warn('[Hotel KB Delete S3 Warning]:', s3Err.message);
    }

    await Promise.all([
      HotelKnowledgeChunk.deleteMany({ docId }),
      HotelKnowledgeDoc.deleteOne({ docId }),
    ]);

    return res.json({ message: 'Document deleted successfully', docId });
  } catch (error) {
    console.error('[Hotel KB Delete Error]:', error);
    return res.status(500).json({ message: 'Failed to delete document' });
  }
};

/**
 * POST /api/ai-kb/reindex
 */
export const reindexHotelDoc = async (req, res) => {
  try {
    const { docId } = req.body || {};
    if (!docId) return res.status(400).json({ message: 'docId is required' });

    const { HotelKnowledgeDoc, HotelKnowledgeChunk } = req.tenantModels;
    const doc = await HotelKnowledgeDoc.findOne({ docId });
    if (!doc) return res.status(404).json({ message: 'Document not found' });

    doc.status = 'processing';
    doc.errorMessage = '';
    await doc.save();

    const buffer = await getCompressedTenantDoc(doc.s3Key, doc.storageType, req.tenantRecord);
    const segments = await extractDocumentSegments(buffer, doc.fileName);
    const chunks = chunkSegments(segments);
    const embeddings = await generateEmbeddings(chunks.map((c) => c.content));

    await HotelKnowledgeChunk.deleteMany({ docId });
    const chunkDocs = chunks.map((chunk, idx) => ({
      docId,
      guestHouseId: doc.guestHouseId,
      fileName: doc.fileName,
      chunkIndex: chunk.chunkIndex,
      content: chunk.content,
      metadata: chunk.metadata,
      embedding: embeddings[idx],
    }));

    if (chunkDocs.length) {
      await HotelKnowledgeChunk.insertMany(chunkDocs);
    }

    doc.chunkCount = chunkDocs.length;
    doc.status = 'indexed';
    await doc.save();

    return res.json({ message: 'Document re-indexed successfully', document: doc });
  } catch (error) {
    console.error('[Hotel KB Reindex Error]:', error);
    return res.status(500).json({ message: error.message || 'Failed to re-index document' });
  }
};
