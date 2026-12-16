import axios from 'axios';

const resolveSaApiBaseUrl = () => {
  if (import.meta.env.VITE_SA_API_BASE_URL) {
    return import.meta.env.VITE_SA_API_BASE_URL.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    const { protocol, hostname } = window.location;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      const saBackendPort = import.meta.env.VITE_SA_BACKEND_PORT || '5005';
      return `${protocol}//${hostname}:${saBackendPort}/api/v1`;
    }
    return `${window.location.origin}/api/v1`;
  }
  return '/api/v1';
};

const API_BASE_URL = resolveSaApiBaseUrl();

const saApi = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

saApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('sa_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const saAuthApi = {
  login: (email, password) => saApi.post('/sa/auth/login', { email, password }),
};

export const saTenantApi = {
  getDashboardSummary: () => saApi.get('/sa/tenants/dashboard-summary'),
  listTenants: () => saApi.get('/sa/tenants'),
  getTenant: (tenantId) => saApi.get(`/sa/tenants/${tenantId}`),
  provisionTenant: (data) => saApi.post('/sa/tenants/provision', data),
  updateTenant: (tenantId, data) => saApi.put(`/sa/tenants/${tenantId}`, data),
  toggleTenantStatus: (tenantId) => saApi.patch(`/sa/tenants/${tenantId}/status`),
  updateTenantPlan: (tenantId, plan) => saApi.patch(`/sa/tenants/${tenantId}/plan`, { plan }),
  toggleAiChatbot: (tenantId, enabled) => saApi.post('/sa/tenants/toggle-ai-chatbot', { tenantId, enabled }),
  updateFeatures: (tenantId, features) => saApi.post('/sa/tenants/update-features', { tenantId, ...features }),
  getPlatformStats: () => saApi.get('/sa/tenants/stats'),
};

export const saPackageApi = {
  list: () => saApi.get('/sa/packages'),
  create: (data) => saApi.post('/sa/packages', data),
};

export const saKbApi = {
  upload: (formData) => saApi.post('/sa/knowledge-base/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }),
  list: (payload) => saApi.post('/sa/knowledge-base/list', payload),
  deleteDoc: (docId) => saApi.post('/sa/knowledge-base/delete', { docId }),
  reindexDoc: (docId) => saApi.post('/sa/knowledge-base/reindex', { docId }),
};

export default saApi;
