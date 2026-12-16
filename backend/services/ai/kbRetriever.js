import mongoose from 'mongoose';
import { connectMasterDb } from '../../config/dbManager.js';
import { generateEmbeddings, cosineSimilarity } from '../../utils/aiEmbedder.js';

const getCentralChunkModel = async () => {
  const master = await connectMasterDb();
  if (master.models.CentralKnowledgeChunk) return master.models.CentralKnowledgeChunk;

  const schema = new mongoose.Schema({
    docId: String,
    fileName: String,
    category: String,
    chunkIndex: Number,
    content: String,
    metadata: {
      page: Number,
      sheet: String,
    },
    embedding: [Number],
  }, { timestamps: true, collection: 'central_knowledge_chunks' });

  return master.model('CentralKnowledgeChunk', schema);
};

const vectorSearchOrCosine = async (Model, queryVector, filter = {}, limit = 4) => {
  const mode = process.env.VECTOR_SEARCH_MODE || 'auto';

  if (mode === 'atlas' || mode === 'auto') {
    try {
      const pipeline = [
        {
          $vectorSearch: {
            index: 'vector_index',
            path: 'embedding',
            queryVector,
            numCandidates: Math.max(20, limit * 10),
            limit,
            ...(Object.keys(filter).length ? { filter } : {}),
          },
        },
        {
          $project: {
            docId: 1,
            fileName: 1,
            content: 1,
            metadata: 1,
            score: { $meta: 'vectorSearchScore' },
          },
        },
      ];
      const results = await Model.aggregate(pipeline);
      if (results.length) return results;
    } catch {
      if (mode === 'atlas') throw new Error('Atlas vector_index query failed');
    }
  }

  // Cosine similarity fallback for local/standard MongoDB
  const candidates = await Model.find(filter)
    .select('docId fileName content metadata embedding')
    .limit(500)
    .lean();

  const scored = candidates
    .map((item) => ({
      docId: item.docId,
      fileName: item.fileName,
      content: item.content,
      metadata: item.metadata,
      score: cosineSimilarity(queryVector, item.embedding),
    }))
    .filter((item) => item.score > 0.05)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored;
};

/**
 * Retrieves top-K relevant snippets from both the tenant's Hotel KB and Central Software KB.
 */
export const retrieveHybridKnowledge = async ({ query, tenantModels, guestHouseId = null }) => {
  const [queryVector] = await generateEmbeddings([query]);
  if (!queryVector) return [];

  const hotelFilter = guestHouseId
    ? { $or: [{ guestHouseId: null }, { guestHouseId }] }
    : {};

  const CentralKnowledgeChunk = await getCentralChunkModel();
  const { HotelKnowledgeChunk } = tenantModels;

  const [hotelResults, centralResults] = await Promise.all([
    vectorSearchOrCosine(HotelKnowledgeChunk, queryVector, hotelFilter, 4),
    vectorSearchOrCosine(CentralKnowledgeChunk, queryVector, {}, 3),
  ]);

  return [
    ...hotelResults.map((r) => ({ ...r, sourceType: 'hotel_kb' })),
    ...centralResults.map((r) => ({ ...r, sourceType: 'software_kb' })),
  ].sort((a, b) => b.score - a.score);
};
