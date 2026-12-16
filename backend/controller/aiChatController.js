import { v4 as uuidv4 } from 'uuid';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { retrieveHybridKnowledge } from '../services/ai/kbRetriever.js';
import { getToolDeclarationsForRole, executeLiveDataTool } from '../services/ai/liveDataTools.js';
import { normalizeRole } from '../utils/roles.js';

const getAuthUserId = (req) => req.user?._id || req.userInfo?.userId || req.userInfo?.id || req.userInfo?._id;

const buildSystemInstruction = (userInfo) => {
  const role = normalizeRole(userInfo?.role);
  return [
    'You are the official AI Help, Support, and Operations Assistant for this hotel management software.',
    `Current user role: ${role}.`,
    'Rules:',
    '1. Answer software usage questions using the provided Software Knowledge Base snippets.',
    '2. Answer hotel policy, tariff, and SOP questions using the provided Hotel Knowledge Base snippets.',
    '3. For live operational data (todays bookings, outstanding balances, occupancy, inventory), ALWAYS call the available live data tools.',
    '4. Never invent numbers, booking IDs, or policies. If information is missing, state clearly what is not found.',
    '5. Never expose passwords, tokens, API keys, or internal database schemas.',
    '6. Format responses cleanly with real line breaks: put each heading (###), paragraph, and numbered step (1., 2., 3.) on its own separate line with a blank line between sections. Use **bold** for UI menu/button names (e.g., **Invoice List**, **Print / Download PDF**) instead of raw URL paths unless asked.',
  ].join('\n');
};

/**
 * POST /api/ai-chatbot/chat
 */
export const sendChatMessage = async (req, res) => {
  try {
    const message = String(req.body?.message || '').trim();
    if (!message) {
      return res.status(400).json({ message: 'Message is required.' });
    }

    const authUserId = getAuthUserId(req);
    const { ChatSession, ChatMessage } = req.tenantModels;
    let sessionId = req.body?.sessionId ? String(req.body.sessionId).trim() : null;

    if (!sessionId) {
      sessionId = uuidv4();
      await ChatSession.create({
        sessionId,
        userId: authUserId,
        userRole: normalizeRole(req.userInfo.role),
        guestHouseId: typeof req.userInfo.assignedGuestHouseId === 'object'
          ? req.userInfo.assignedGuestHouseId?.guestHouseId
          : (req.userInfo.assignedGuestHouseId || null),
        title: message.slice(0, 80),
        lastMessageAt: new Date(),
      });
    } else {
      await ChatSession.updateOne(
        { sessionId, userId: authUserId },
        { $set: { lastMessageAt: new Date() } }
      );
    }

    await ChatMessage.create({ sessionId, role: 'user', content: message });

    const scopedGhId = typeof req.userInfo.assignedGuestHouseId === 'object'
      ? req.userInfo.assignedGuestHouseId?.guestHouseId
      : (req.userInfo.assignedGuestHouseId || null);

    const kbSnippets = await retrieveHybridKnowledge({
      query: message,
      tenantModels: req.tenantModels,
      guestHouseId: scopedGhId,
    });

    const contextBlock = kbSnippets.length
      ? kbSnippets
          .map((s, i) => `[${i + 1}] (${s.sourceType === 'hotel_kb' ? 'Hotel KB' : 'Software KB'}: ${s.fileName})\n${s.content}`)
          .join('\n\n')
      : 'No matching knowledge base documents were found.';

    const sources = Array.from(
      new Map(kbSnippets.map((s) => [`${s.sourceType}:${s.fileName}`, { type: s.sourceType, name: s.fileName }])).values()
    );
    const toolsUsed = [];

    let reply = '';
    const apiKey = process.env.AI_API_KEY || process.env.GEMINI_API_KEY;

    if (!apiKey) {
      // Graceful non-LLM fallback when AI_API_KEY is not yet configured
      reply = kbSnippets.length
        ? `**AI API Key not configured yet** — here are the top matching excerpts from your Knowledge Base:\n\n${kbSnippets
            .slice(0, 3)
            .map((s) => `- **${s.fileName}**: ${s.content.slice(0, 300)}...`)
            .join('\n')}`
        : 'AI_API_KEY is not configured in the backend `.env` file yet. Please add `AI_API_KEY` to enable full conversational AI & live database answers.';
    } else {
      const genAI = new GoogleGenerativeAI(apiKey);
      const toolDeclarations = getToolDeclarationsForRole(req.userInfo.role);
      const rawChatModel = process.env.AI_CHAT_MODEL || 'gemini-3.5-flash-lite';
      const chatModelName = rawChatModel === 'gemini-2.5-flash' ? 'gemini-3.5-flash-lite' : rawChatModel;
      const model = genAI.getGenerativeModel({
        model: chatModelName,
        systemInstruction: buildSystemInstruction(req.userInfo),
        tools: [{ functionDeclarations: toolDeclarations }],
      });

      const promptWithContext = `Relevant Knowledge Base Context:\n${contextBlock}\n\nUser Question:\n${message}`;
      const contents = [{ role: 'user', parts: [{ text: promptWithContext }] }];
      let result = await model.generateContent({ contents });
      let response = result.response;

      // Handle up to 3 tool-call rounds (Gemini 3.5 requires role 'user' for functionResponse)
      for (let step = 0; step < 3; step++) {
        const calls = response.functionCalls?.();
        if (!calls || !calls.length) break;

        const modelParts = response.candidates?.[0]?.content?.parts || [];
        contents.push({ role: 'model', parts: modelParts });

        const toolResponseParts = [];
        for (const call of calls) {
          toolsUsed.push(call.name);
          const toolResult = await executeLiveDataTool(call.name, call.args || {}, {
            tenantModels: req.tenantModels,
            userInfo: { ...req.userInfo, userId: authUserId },
          });
          toolResponseParts.push({
            functionResponse: {
              name: call.name,
              response: toolResult,
            },
          });
        }

        if (toolsUsed.length && !sources.some((s) => s.type === 'live_db')) {
          sources.push({ type: 'live_db', name: 'Live Hotel Database' });
        }

        contents.push({ role: 'user', parts: toolResponseParts });
        result = await model.generateContent({ contents });
        response = result.response;
      }

      reply = response.text?.() || 'I could not generate a response. Please try rephrasing your question.';
    }

    await ChatMessage.create({
      sessionId,
      role: 'assistant',
      content: reply,
      sources,
      toolsUsed,
    });

    return res.json({
      sessionId,
      reply,
      sources,
      toolsUsed,
    });
  } catch (error) {
    console.error('[AI Chat Error]:', error);
    return res.status(500).json({ message: error.message || 'Failed to process chat message' });
  }
};

/**
 * POST /api/ai-chatbot/sessions
 */
export const listChatSessions = async (req, res) => {
  try {
    const { ChatSession } = req.tenantModels;
    const page = Math.max(1, parseInt(req.body?.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.body?.limit, 10) || 15));

    const filter = { userId: getAuthUserId(req) };
    const [sessions, total] = await Promise.all([
      ChatSession.find(filter)
        .sort({ lastMessageAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      ChatSession.countDocuments(filter),
    ]);

    return res.json({
      sessions,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (error) {
    console.error('[AI Sessions Error]:', error);
    return res.status(500).json({ message: 'Failed to load chat sessions' });
  }
};

/**
 * POST /api/ai-chatbot/history
 */
export const getChatHistory = async (req, res) => {
  try {
    const { sessionId } = req.body || {};
    if (!sessionId) return res.status(400).json({ message: 'sessionId is required' });

    const { ChatSession, ChatMessage } = req.tenantModels;
    const session = await ChatSession.findOne({ sessionId, userId: getAuthUserId(req) }).lean();
    if (!session) return res.status(404).json({ message: 'Session not found' });

    const messages = await ChatMessage.find({ sessionId }).sort({ createdAt: 1 }).lean();
    return res.json({ session, messages });
  } catch (error) {
    console.error('[AI History Error]:', error);
    return res.status(500).json({ message: 'Failed to load chat history' });
  }
};

/**
 * POST /api/ai-chatbot/delete-session
 */
export const deleteChatSession = async (req, res) => {
  try {
    const { sessionId } = req.body || {};
    if (!sessionId) return res.status(400).json({ message: 'sessionId is required' });

    const { ChatSession, ChatMessage } = req.tenantModels;
    const session = await ChatSession.findOne({ sessionId, userId: getAuthUserId(req) });
    if (!session) return res.status(404).json({ message: 'Session not found' });

    await Promise.all([
      ChatMessage.deleteMany({ sessionId }),
      ChatSession.deleteOne({ sessionId }),
    ]);

    return res.json({ message: 'Chat session deleted', sessionId });
  } catch (error) {
    console.error('[AI Delete Session Error]:', error);
    return res.status(500).json({ message: 'Failed to delete chat session' });
  }
};
