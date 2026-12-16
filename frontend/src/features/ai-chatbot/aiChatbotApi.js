import api from '../../utils/api';

export const aiKbApi = {
  uploadHotelDoc: (formData) =>
    api.post('/api/ai-kb/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  listHotelDocs: (payload) => api.post('/api/ai-kb/list', payload),
  deleteHotelDoc: (docId) => api.post('/api/ai-kb/delete', { docId }),
  reindexHotelDoc: (docId) => api.post('/api/ai-kb/reindex', { docId }),
};

export const aiChatApi = {
  sendMessage: (payload) => api.post('/api/ai-chatbot/chat', payload),
  listSessions: (payload) => api.post('/api/ai-chatbot/sessions', payload),
  getHistory: (sessionId) => api.post('/api/ai-chatbot/history', { sessionId }),
  deleteSession: (sessionId) => api.post('/api/ai-chatbot/delete-session', { sessionId }),
};
