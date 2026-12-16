import React, { useState, useEffect, useCallback } from 'react';
import { saKbApi } from '../api/saApi';
import { UploadCloud, Trash2, RefreshCw, Search, FileText, ChevronLeft, ChevronRight } from 'lucide-react';

const formatBytes = (bytes = 0) => {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export const CentralKnowledgeBase = () => {
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const [selectedFile, setSelectedFile] = useState(null);
  const [docTitle, setDocTitle] = useState('');
  const [uploadCategory, setUploadCategory] = useState('general');
  const [feedback, setFeedback] = useState(null);

  const fetchDocs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await saKbApi.list({ page, limit: 10, search, category: categoryFilter });
      setDocs(res.data?.docs || []);
      setTotalPages(res.data?.pagination?.totalPages || 1);
      setTotal(res.data?.pagination?.total || 0);
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Failed to load documents' });
    } finally {
      setLoading(false);
    }
  }, [page, search, categoryFilter]);

  useEffect(() => {
    fetchDocs();
  }, [fetchDocs]);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      setFeedback({ type: 'error', text: 'Please select a file first.' });
      return;
    }

    setUploading(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('title', docTitle.trim() || selectedFile.name);
      formData.append('category', uploadCategory);

      await saKbApi.upload(formData);
      setFeedback({ type: 'success', text: 'Software knowledge document uploaded, compressed to S3, and indexed.' });
      setSelectedFile(null);
      setDocTitle('');
      setPage(1);
      fetchDocs();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Upload failed' });
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (docId) => {
    try {
      await saKbApi.deleteDoc(docId);
      setFeedback({ type: 'success', text: 'Document deleted.' });
      fetchDocs();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Failed to delete document' });
    }
  };

  const handleReindex = async (docId) => {
    try {
      await saKbApi.reindexDoc(docId);
      setFeedback({ type: 'success', text: 'Document re-indexed.' });
      fetchDocs();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Failed to re-index document' });
    }
  };

  return (
    <div style={{ padding: '28px 32px', maxWidth: '1280px', margin: '0 auto' }}>
      <h1 style={{ fontSize: '24px', fontWeight: '800', color: '#0f172a', marginBottom: '20px' }}>
        Software Knowledge Base
      </h1>

      {feedback && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '8px',
            marginBottom: '18px',
            fontSize: '13px',
            fontWeight: '600',
            background: feedback.type === 'error' ? '#fef2f2' : '#f0fdf4',
            color: feedback.type === 'error' ? '#b91c1c' : '#166534',
            border: `1px solid ${feedback.type === 'error' ? '#fecaca' : '#bbf7d0'}`,
          }}
        >
          {feedback.text}
        </div>
      )}

      {/* Upload Form */}
      <form
        onSubmit={handleUpload}
        className="panel-card"
        style={{ padding: '20px 24px', marginBottom: '24px', display: 'grid', gridTemplateColumns: '1.5fr 1fr 1.5fr auto', gap: '14px', alignItems: 'end' }}
      >
        <div>
          <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '6px' }}>
            Document Title
          </label>
          <input
            type="text"
            placeholder="e.g. Booking & Billing Guide"
            value={docTitle}
            onChange={(e) => setDocTitle(e.target.value)}
            style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '6px' }}>
            Category
          </label>
          <select
            value={uploadCategory}
            onChange={(e) => setUploadCategory(e.target.value)}
            style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px', background: '#fff' }}
          >
            <option value="general">General</option>
            <option value="booking">Booking</option>
            <option value="billing">Billing & GST</option>
            <option value="inventory">Inventory</option>
            <option value="admin">Admin</option>
          </select>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#475569', marginBottom: '6px' }}>
            File (PDF, DOCX, XLSX, CSV, MD)
          </label>
          <input
            type="file"
            accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,.md"
            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', background: '#f8fafc' }}
          />
        </div>

        <button
          type="submit"
          disabled={uploading}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 18px',
            borderRadius: '8px',
            background: '#2563eb',
            color: '#fff',
            fontWeight: '700',
            fontSize: '14px',
            border: 'none',
            cursor: uploading ? 'not-allowed' : 'pointer',
            opacity: uploading ? 0.65 : 1,
          }}
        >
          <UploadCloud size={17} />
          {uploading ? 'Indexing...' : 'Upload & Index'}
        </button>
      </form>

      {/* Paginated Documents Table */}
      <div className="panel-card" style={{ padding: '20px 24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', gap: '12px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '7px 12px', width: '300px' }}>
            <Search size={16} color="#64748b" />
            <input
              type="text"
              placeholder="Search documents..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              style={{ border: 'none', outline: 'none', width: '100%', fontSize: '13px' }}
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}
            style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', background: '#fff' }}
          >
            <option value="all">All Categories</option>
            <option value="general">General</option>
            <option value="booking">Booking</option>
            <option value="billing">Billing & GST</option>
            <option value="inventory">Inventory</option>
            <option value="admin">Admin</option>
          </select>
        </div>

        <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: '10px' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontSize: '12px', color: '#475569', textTransform: 'uppercase' }}>
                <th style={{ padding: '12px 14px' }}>Title</th>
                <th style={{ padding: '12px 14px' }}>Category</th>
                <th style={{ padding: '12px 14px' }}>Original / S3 Gzip</th>
                <th style={{ padding: '12px 14px' }}>Chunks</th>
                <th style={{ padding: '12px 14px' }}>Status</th>
                <th style={{ padding: '12px 14px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>Loading...</td></tr>
              ) : docs.length === 0 ? (
                <tr><td colSpan={6} style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>No documents uploaded yet.</td></tr>
              ) : docs.map((doc) => (
                <tr key={doc.docId} style={{ borderBottom: '1px solid #f1f5f9', fontSize: '13px' }}>
                  <td style={{ padding: '12px 14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '700', color: '#0f172a' }}>
                      <FileText size={16} color="#2563eb" />
                      <span>{doc.title}</span>
                    </div>
                  </td>
                  <td style={{ padding: '12px 14px', textTransform: 'capitalize' }}>{doc.category}</td>
                  <td style={{ padding: '12px 14px', color: '#475569' }}>
                    {formatBytes(doc.originalSize)} / {formatBytes(doc.compressedSize)}
                  </td>
                  <td style={{ padding: '12px 14px', fontWeight: '700' }}>{doc.chunkCount}</td>
                  <td style={{ padding: '12px 14px' }}>
                    <span
                      style={{
                        padding: '3px 9px',
                        borderRadius: '999px',
                        fontSize: '11px',
                        fontWeight: '700',
                        textTransform: 'uppercase',
                        background: doc.status === 'indexed' ? '#dcfce7' : doc.status === 'failed' ? '#fee2e2' : '#fef9c3',
                        color: doc.status === 'indexed' ? '#166534' : doc.status === 'failed' ? '#991b1b' : '#854d0e',
                      }}
                    >
                      {doc.status}
                    </span>
                  </td>
                  <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => handleReindex(doc.docId)}
                        title="Re-index"
                        style={{ padding: '6px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}
                      >
                        <RefreshCw size={14} color="#2563eb" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(doc.docId)}
                        title="Delete"
                        style={{ padding: '6px', borderRadius: '6px', border: '1px solid #fecaca', background: '#fef2f2', cursor: 'pointer' }}
                      >
                        <Trash2 size={14} color="#dc2626" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '14px', fontSize: '13px', color: '#475569' }}>
          <span>Total: {total}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', cursor: page <= 1 ? 'not-allowed' : 'pointer' }}
            >
              <ChevronLeft size={15} />
            </button>
            <span>Page {page} of {totalPages}</span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', cursor: page >= totalPages ? 'not-allowed' : 'pointer' }}
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
