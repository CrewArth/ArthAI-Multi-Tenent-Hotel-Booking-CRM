import { v4 as uuidv4 } from 'uuid';
import { connectCentralDb } from '../config/db.js';
import centralKnowledgeDocSchema from '../models/CentralKnowledgeDoc.js';
import centralKnowledgeChunkSchema from '../models/CentralKnowledgeChunk.js';
import { extractDocumentSegments, getFileExtension, isSupportedDocument } from '../utils/docParser.js';
import { chunkSegments, generateEmbeddings } from '../utils/aiEmbedder.js';
import {
  uploadCompressedDocToS3,
  getCompressedDocFromS3,
  deleteCompressedDocFromS3,
} from '../utils/s3UploadService.js';

const getModels = async () => {
  const master = await connectCentralDb();
  const CentralKnowledgeDoc = master.models.CentralKnowledgeDoc || master.model('CentralKnowledgeDoc', centralKnowledgeDocSchema);
  const CentralKnowledgeChunk = master.models.CentralKnowledgeChunk || master.model('CentralKnowledgeChunk', centralKnowledgeChunkSchema);
  return { CentralKnowledgeDoc, CentralKnowledgeChunk };
};

/**
 * POST /api/v1/sa/knowledge-base/upload
 */
export const uploadCentralDoc = async (req, res) => {
  const file = req.file;
  if (!file) {
    return res.status(400).json({ message: 'Please upload a document file.' });
  }
  if (!isSupportedDocument(file.originalname)) {
    return res.status(400).json({ message: 'Unsupported file type. Allowed: PDF, DOCX, XLSX, XLS, CSV, TXT, MD.' });
  }

  const { CentralKnowledgeDoc, CentralKnowledgeChunk } = await getModels();
  const docId = uuidv4();
  const fileExt = getFileExtension(file.originalname);
  const category = ['general', 'booking', 'billing', 'inventory', 'admin'].includes(req.body?.category)
    ? req.body.category
    : 'general';
  const title = String(req.body?.title || file.originalname).trim();

  const doc = await CentralKnowledgeDoc.create({
    docId,
    title,
    fileName: file.originalname,
    mimeType: file.mimetype || 'application/octet-stream',
    fileExt,
    category,
    originalSize: file.size,
    status: 'processing',
    uploadedBy: req.saUser?._id || null,
  });

  try {
    const segments = await extractDocumentSegments(file.buffer, file.originalname);
    const chunks = chunkSegments(segments);
    const embeddings = await generateEmbeddings(chunks.map((c) => c.content));

    const s3Key = `central-kb/${docId}/${file.originalname}.gz`;
    const storageResult = await uploadCompressedDocToS3(s3Key, file.buffer, file.mimetype);

    const chunkDocs = chunks.map((chunk, idx) => ({
      docId,
      fileName: file.originalname,
      category,
      chunkIndex: chunk.chunkIndex,
      content: chunk.content,
      metadata: chunk.metadata,
      embedding: embeddings[idx],
    }));

    if (chunkDocs.length) {
      await CentralKnowledgeChunk.insertMany(chunkDocs);
    }

    doc.compressedSize = storageResult.compressedSize;
    doc.s3Key = storageResult.s3Key;
    doc.s3Bucket = storageResult.s3Bucket;
    doc.storageType = storageResult.storageType;
    doc.chunkCount = chunkDocs.length;
    doc.status = 'indexed';
    await doc.save();

    return res.status(201).json({
      message: 'Software knowledge document indexed successfully',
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
 * POST /api/v1/sa/knowledge-base/list
 */
export const listCentralDocs = async (req, res) => {
  try {
    const { CentralKnowledgeDoc } = await getModels();
    const page = Math.max(1, parseInt(req.body?.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.body?.limit, 10) || 10));
    const search = String(req.body?.search || '').trim();
    const category = String(req.body?.category || '').trim();

    const filter = {};
    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { fileName: { $regex: search, $options: 'i' } },
      ];
    }
    if (category && category !== 'all') {
      filter.category = category;
    }

    const [docs, total] = await Promise.all([
      CentralKnowledgeDoc.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      CentralKnowledgeDoc.countDocuments(filter),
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
    console.error('[Central KB List Error]:', error);
    return res.status(500).json({ message: 'Failed to list software knowledge documents' });
  }
};

/**
 * POST /api/v1/sa/knowledge-base/delete
 */
export const deleteCentralDoc = async (req, res) => {
  try {
    const { docId } = req.body || {};
    if (!docId) return res.status(400).json({ message: 'docId is required' });

    const { CentralKnowledgeDoc, CentralKnowledgeChunk } = await getModels();
    const doc = await CentralKnowledgeDoc.findOne({ docId });
    if (!doc) return res.status(404).json({ message: 'Document not found' });

    try {
      await deleteCompressedDocFromS3(doc.s3Key, doc.storageType);
    } catch (s3Err) {
      console.warn('[Central KB Delete S3 Warning]:', s3Err.message);
    }

    await Promise.all([
      CentralKnowledgeChunk.deleteMany({ docId }),
      CentralKnowledgeDoc.deleteOne({ docId }),
    ]);

    return res.json({ message: 'Document deleted successfully', docId });
  } catch (error) {
    console.error('[Central KB Delete Error]:', error);
    return res.status(500).json({ message: 'Failed to delete document' });
  }
};

/**
 * POST /api/v1/sa/knowledge-base/reindex
 */
export const reindexCentralDoc = async (req, res) => {
  try {
    const { docId } = req.body || {};
    if (!docId) return res.status(400).json({ message: 'docId is required' });

    const { CentralKnowledgeDoc, CentralKnowledgeChunk } = await getModels();
    const doc = await CentralKnowledgeDoc.findOne({ docId });
    if (!doc) return res.status(404).json({ message: 'Document not found' });

    doc.status = 'processing';
    doc.errorMessage = '';
    await doc.save();

    const buffer = await getCompressedDocFromS3(doc.s3Key, doc.storageType);
    const segments = await extractDocumentSegments(buffer, doc.fileName);
    const chunks = chunkSegments(segments);
    const embeddings = await generateEmbeddings(chunks.map((c) => c.content));

    await CentralKnowledgeChunk.deleteMany({ docId });
    const chunkDocs = chunks.map((chunk, idx) => ({
      docId,
      fileName: doc.fileName,
      category: doc.category,
      chunkIndex: chunk.chunkIndex,
      content: chunk.content,
      metadata: chunk.metadata,
      embedding: embeddings[idx],
    }));

    if (chunkDocs.length) {
      await CentralKnowledgeChunk.insertMany(chunkDocs);
    }

    doc.chunkCount = chunkDocs.length;
    doc.status = 'indexed';
    await doc.save();

    return res.json({ message: 'Document re-indexed successfully', document: doc });
  } catch (error) {
    console.error('[Central KB Reindex Error]:', error);
    return res.status(500).json({ message: error.message || 'Failed to re-index document' });
  }
};
