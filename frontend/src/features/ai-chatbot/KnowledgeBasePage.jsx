import { useState, useEffect, useCallback } from 'react';
import { useSelector } from 'react-redux';
import { toast } from 'react-toastify';
import { UploadCloud, Trash2, RefreshCw, Search, FileText, ChevronLeft, ChevronRight, Database } from 'lucide-react';
import { aiKbApi } from './aiChatbotApi';
import api from '../../utils/api';
import './aiChatbot.css';

const formatBytes = (bytes = 0) => {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export default function KnowledgeBasePage() {
  const aiChatbotEnabled = useSelector((state) => state.siteSettings.aiChatbotEnabled);
  const [hotelDocs, setHotelDocs] = useState([]);
  const [guestHouses, setGuestHouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [guestHouseFilter, setGuestHouseFilter] = useState('all');

  const [selectedFile, setSelectedFile] = useState(null);
  const [title, setTitle] = useState('');
  const [uploadGuestHouseId, setUploadGuestHouseId] = useState('all');

  useEffect(() => {
    api.post('/api/guesthouses/list', { page: 1, limit: 100 })
      .then((res) => {
        const list = res.data?.guestHouses || res.data?.guesthouses || res.data?.data || [];
        if (Array.isArray(list)) setGuestHouses(list);
      })
      .catch(() => {});
  }, []);

  const fetchDocs = useCallback(async () => {
    if (!aiChatbotEnabled) return;
    setLoading(true);
    try {
      const res = await aiKbApi.listHotelDocs({
        page,
        limit: 10,
        search,
        guestHouseId: guestHouseFilter,
      });
      setHotelDocs(res.data?.docs || []);
      setTotalPages(res.data?.pagination?.totalPages || 1);
      setTotal(res.data?.pagination?.total || 0);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load knowledge base');
    } finally {
      setLoading(false);
    }
  }, [page, search, guestHouseFilter, aiChatbotEnabled]);

  useEffect(() => {
    fetchDocs();
  }, [fetchDocs]);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      toast.error('Please select a Word, PDF, or Excel file.');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('title', title.trim() || selectedFile.name);
      formData.append('guestHouseId', uploadGuestHouseId);

      await aiKbApi.uploadHotelDoc(formData);
      toast.success('Document compressed, saved to S3, and indexed in MongoDB.');
      setSelectedFile(null);
      setTitle('');
      setPage(1);
      fetchDocs();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (docId) => {
    try {
      await aiKbApi.deleteHotelDoc(docId);
      toast.success('Document deleted.');
      fetchDocs();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete document');
    }
  };

  const handleReindex = async (docId) => {
    try {
      await aiKbApi.reindexHotelDoc(docId);
      toast.success('Document re-indexed.');
      fetchDocs();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to re-index document');
    }
  };

  if (!aiChatbotEnabled) {
    return (
      <div className="kb-page">
        <div className="kb-disabled-card">
          <Database size={28} />
          <h2>AI Chatbot is not enabled for this hotel</h2>
        </div>
      </div>
    );
  }

  return (
    <div className="kb-page">
      <div className="kb-header">
        <h1 className="page-title">AI Knowledge Base</h1>
      </div>

      <form className="kb-upload-card" onSubmit={handleUpload}>
          <div className="kb-field">
            <label>Document Title</label>
            <input
              type="text"
              placeholder="e.g. Check-in Policy & Tariff"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="kb-field">
            <label>Property Scope</label>
            <select
              value={uploadGuestHouseId}
              onChange={(e) => setUploadGuestHouseId(e.target.value)}
            >
              <option value="all">All Properties</option>
              {guestHouses.map((gh) => (
                <option key={gh.guestHouseId || gh._id} value={gh.guestHouseId || gh._id}>
                  {gh.guestHouseName || gh.name}
                </option>
              ))}
            </select>
          </div>

          <div className="kb-field">
            <label>File (PDF, DOCX, XLSX, XLS, CSV)</label>
            <input
              type="file"
              accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,.md"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            />
          </div>

          <button type="submit" className="kb-upload-btn" disabled={uploading}>
            <UploadCloud size={17} />
            <span>{uploading ? 'Indexing...' : 'Upload & Index'}</span>
          </button>
        </form>

      <div className="kb-table-card">
        <div className="kb-toolbar">
          <div className="kb-search-box">
            <Search size={16} />
            <input
              type="text"
              placeholder="Search documents..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            />
          </div>

          <select
            className="kb-filter-select"
            value={guestHouseFilter}
            onChange={(e) => { setGuestHouseFilter(e.target.value); setPage(1); }}
          >
            <option value="all">All Properties</option>
            {guestHouses.map((gh) => (
              <option key={gh.guestHouseId || gh._id} value={gh.guestHouseId || gh._id}>
                {gh.guestHouseName || gh.name}
              </option>
            ))}
          </select>
        </div>

        <div className="kb-table-scroll">
          <table className="kb-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Type</th>
                <th>Original / Gzip S3</th>
                <th>Chunks</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '24px' }}>
                    Loading...
                  </td>
                </tr>
              ) : hotelDocs.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '24px' }}>
                    No documents found.
                  </td>
                </tr>
              ) : hotelDocs.map((doc) => (
                <tr key={doc.docId}>
                  <td>
                    <div className="kb-doc-name">
                      <FileText size={16} />
                      <span>{doc.title}</span>
                    </div>
                  </td>
                  <td style={{ textTransform: 'uppercase' }}>{doc.fileExt}</td>
                  <td>{formatBytes(doc.originalSize)} / {formatBytes(doc.compressedSize)}</td>
                  <td>{doc.chunkCount}</td>
                  <td>
                    <span className={`kb-status-badge kb-status-${doc.status}`}>
                      {doc.status}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div className="kb-actions">
                      <button
                        type="button"
                        title="Re-index"
                        onClick={() => handleReindex(doc.docId)}
                        className="kb-icon-btn"
                      >
                        <RefreshCw size={14} />
                      </button>
                      <button
                        type="button"
                        title="Delete"
                        onClick={() => handleDelete(doc.docId)}
                        className="kb-icon-btn danger"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="kb-pagination">
          <span>Total: {total}</span>
          <div className="kb-pagination-controls">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft size={15} />
            </button>
            <span>Page {page} of {totalPages}</span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
