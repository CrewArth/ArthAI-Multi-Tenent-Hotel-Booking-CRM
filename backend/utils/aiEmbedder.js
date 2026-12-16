const CHUNK_CHAR_SIZE = 2400;
const CHUNK_OVERLAP = 350;

export const chunkSegments = (segments = []) => {
  const chunks = [];
  let chunkIndex = 0;

  for (const segment of segments) {
    const text = String(segment.text || '').trim();
    if (!text) continue;

    if (text.length <= CHUNK_CHAR_SIZE) {
      chunks.push({
        chunkIndex: chunkIndex++,
        content: text,
        metadata: segment.metadata || {},
      });
      continue;
    }

    let start = 0;
    while (start < text.length) {
      let end = Math.min(start + CHUNK_CHAR_SIZE, text.length);
      if (end < text.length) {
        const lastBreak = Math.max(text.lastIndexOf('\n', end), text.lastIndexOf('. ', end));
        if (lastBreak > start + CHUNK_CHAR_SIZE * 0.5) {
          end = lastBreak + 1;
        }
      }

      const slice = text.slice(start, end).trim();
      if (slice) {
        chunks.push({
          chunkIndex: chunkIndex++,
          content: slice,
          metadata: segment.metadata || {},
        });
      }

      if (end >= text.length) break;
      start = Math.max(end - CHUNK_OVERLAP, start + 1);
    }
  }

  return chunks;
};

const generateFallbackEmbedding = (text, dims = 128) => {
  const vec = new Array(dims).fill(0);
  const words = String(text || '').toLowerCase().split(/\W+/).filter(Boolean);
  for (const word of words) {
    let hash = 2166136261;
    for (let i = 0; i < word.length; i++) {
      hash ^= word.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const idx = Math.abs(hash) % dims;
    vec[idx] += 1;
  }
  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0)) || 1;
  return vec.map((v) => v / norm);
};

export const generateEmbeddings = async (texts = []) => {
  if (!texts.length) return [];

  const apiKey = process.env.AI_API_KEY || process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.warn('[AI Embedder] AI_API_KEY not set. Using deterministic local fallback embeddings.');
    return texts.map((t) => generateFallbackEmbedding(t));
  }

  const rawModel = process.env.AI_EMBED_MODEL || 'gemini-embedding-001';
  const modelName = rawModel === 'text-embedding-004' ? 'gemini-embedding-001' : rawModel;

  const embeddings = [];
  for (const text of texts) {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1/models/${modelName}:embedContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: `models/${modelName}`,
          content: { parts: [{ text }] },
        }),
      }
    );
    const data = await resp.json();
    if (!resp.ok || !data?.embedding?.values) {
      throw new Error(data?.error?.message || `Gemini embedContent failed (${resp.status})`);
    }
    embeddings.push(data.embedding.values);
  }
  return embeddings;
};

export const cosineSimilarity = (vecA = [], vecB = []) => {
  if (!vecA.length || vecA.length !== vecB.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom ? dot / denom : 0;
};
