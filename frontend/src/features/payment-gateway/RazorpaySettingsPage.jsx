import { useState, useEffect, useCallback } from 'react';
import { useSelector } from 'react-redux';
import { toast } from 'react-toastify';
import {
  CreditCard,
  ShieldCheck,
  RefreshCw,
  Search,
  Copy,
  ChevronLeft,
  ChevronRight,
  Building2,
  Settings,
  X,
} from 'lucide-react';
import { razorpayApi } from './razorpayApi';
import { resolveBaseURL } from '../../utils/api';
import './paymentGateway.css';

export default function RazorpaySettingsPage() {
  const onlinePaymentEnabled = useSelector((state) => state.siteSettings.onlinePaymentEnabled);

  const [mainConfig, setMainConfig] = useState({
    isConfigured: false,
    maskedKeyId: '',
    hasWebhookSecret: false,
    webhookPath: '',
  });
  const [keyIdInput, setKeyIdInput] = useState('');
  const [keySecretInput, setKeySecretInput] = useState('');
  const [webhookSecretInput, setWebhookSecretInput] = useState('');
  const [savingMain, setSavingMain] = useState(false);
  const [testingMain, setTestingMain] = useState(false);

  const [hotels, setHotels] = useState([]);
  const [loadingHotels, setLoadingHotels] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');

  const [editingHotel, setEditingHotel] = useState(null);
  const [savingHotel, setSavingHotel] = useState(false);
  const [hotelForm, setHotelForm] = useState({
    enabled: true,
    keyId: '',
    keySecret: '',
    webhookSecret: '',
  });

  const loadMainConfig = useCallback(async () => {
    if (!onlinePaymentEnabled) return;
    try {
      const res = await razorpayApi.getMainConfig();
      setMainConfig(res.data || {});
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load default Razorpay configuration');
    }
  }, [onlinePaymentEnabled]);

  const loadHotels = useCallback(async () => {
    if (!onlinePaymentEnabled) return;
    setLoadingHotels(true);
    try {
      const res = await razorpayApi.listHotels({ page, limit: 10, search });
      setHotels(res.data?.hotels || []);
      setTotalPages(res.data?.pagination?.totalPages || 1);
      setTotal(res.data?.pagination?.total || 0);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load hotel Razorpay accounts');
    } finally {
      setLoadingHotels(false);
    }
  }, [page, search, onlinePaymentEnabled]);

  useEffect(() => {
    loadMainConfig();
  }, [loadMainConfig]);

  useEffect(() => {
    loadHotels();
  }, [loadHotels]);

  const handleSaveMain = async (e) => {
    e.preventDefault();
    setSavingMain(true);
    try {
      await razorpayApi.saveMainConfig({
        keyId: keyIdInput || undefined,
        keySecret: keySecretInput || undefined,
        webhookSecret: webhookSecretInput !== '' ? webhookSecretInput : undefined,
      });
      toast.success('Default Razorpay account saved.');
      setKeyIdInput('');
      setKeySecretInput('');
      setWebhookSecretInput('');
      loadMainConfig();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save Razorpay account');
    } finally {
      setSavingMain(false);
    }
  };

  const handleTestMain = async () => {
    setTestingMain(true);
    try {
      const res = await razorpayApi.testMainConnection();
      toast.success(res.data?.message || 'Connection verified.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Connection test failed');
    } finally {
      setTestingMain(false);
    }
  };

  const openHotelModal = (hotel) => {
    setEditingHotel(hotel);
    setHotelForm({
      enabled: hotel.razorpay?.isConfigured ? Boolean(hotel.razorpay?.enabled) : true,
      keyId: '',
      keySecret: '',
      webhookSecret: '',
    });
  };

  const handleSaveHotel = async (e) => {
    e.preventDefault();
    if (!editingHotel) return;
    setSavingHotel(true);
    try {
      await razorpayApi.saveHotelConfig({
        guestHouseId: editingHotel.guestHouseId,
        enabled: hotelForm.enabled,
        keyId: hotelForm.keyId || undefined,
        keySecret: hotelForm.keySecret || undefined,
        webhookSecret: hotelForm.webhookSecret !== '' ? hotelForm.webhookSecret : undefined,
      });
      toast.success(`Razorpay keys saved for ${editingHotel.guestHouseName}.`);
      setEditingHotel(null);
      loadHotels();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save hotel Razorpay keys');
    } finally {
      setSavingHotel(false);
    }
  };

  const handleToggleHotelEnabled = async (hotel) => {
    try {
      await razorpayApi.saveHotelConfig({
        guestHouseId: hotel.guestHouseId,
        enabled: !hotel.razorpay?.enabled,
      });
      loadHotels();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to toggle hotel Razorpay status');
    }
  };

  const handleTestHotel = async (guestHouseId) => {
    try {
      const res = await razorpayApi.testHotelConnection(guestHouseId);
      toast.success(res.data?.message || 'Hotel Razorpay connection verified.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Hotel connection test failed');
    }
  };

  if (!onlinePaymentEnabled) {
    return (
      <div className="pg-page">
        <div className="pg-disabled-card">
          <CreditCard size={28} />
          <h2>Online Payments (Razorpay) is not enabled for this organization</h2>
        </div>
      </div>
    );
  }

  const baseApiUrl = resolveBaseURL() || window.location.origin;
  const orgWebhookUrl = `${baseApiUrl}${mainConfig.webhookPath || ''}`;

  return (
    <div className="pg-page">
      <div className="pg-header">
        <h1 className="page-title">Razorpay Payment Gateway Settings</h1>
        {mainConfig.isConfigured && (
          <span className="pg-badge pg-badge-activated">
            <ShieldCheck size={14} /> Default Account Connected ({mainConfig.maskedKeyId})
          </span>
        )}
      </div>

      {/* Section 1: Organization Default Razorpay Account */}
      <form className="pg-card" onSubmit={handleSaveMain}>
        <div className="pg-card-head">
          <h2>Organization Default Razorpay Account</h2>
          <button
            type="button"
            className="pg-btn-secondary"
            onClick={handleTestMain}
            disabled={testingMain || !mainConfig.isConfigured}
          >
            <RefreshCw size={14} />
            <span>{testingMain ? 'Testing...' : 'Test Connection'}</span>
          </button>
        </div>

        <div className="pg-grid-3">
          <div className="pg-field">
            <label>Key ID</label>
            <input
              type="text"
              placeholder={mainConfig.maskedKeyId || 'rzp_test_... or rzp_live_...'}
              value={keyIdInput}
              onChange={(e) => setKeyIdInput(e.target.value)}
            />
          </div>
          <div className="pg-field">
            <label>Key Secret</label>
            <input
              type="password"
              placeholder={mainConfig.isConfigured ? '•••••••••••• (leave blank to keep)' : 'Enter Key Secret'}
              value={keySecretInput}
              onChange={(e) => setKeySecretInput(e.target.value)}
            />
          </div>
          <div className="pg-field">
            <label>Webhook Secret</label>
            <input
              type="password"
              placeholder={mainConfig.hasWebhookSecret ? '•••••••••••• (leave blank to keep)' : 'Enter Webhook Secret'}
              value={webhookSecretInput}
              onChange={(e) => setWebhookSecretInput(e.target.value)}
            />
          </div>
        </div>

        <div className="pg-main-footer">
          <div className="pg-webhook-box">
            <span>Default Webhook URL:</span>
            <code>{orgWebhookUrl}</code>
            <button
              type="button"
              className="pg-icon-btn"
              title="Copy Webhook URL"
              onClick={() => {
                navigator.clipboard?.writeText(orgWebhookUrl);
                toast.success('Webhook URL copied');
              }}
            >
              <Copy size={14} />
            </button>
          </div>
          <button type="submit" className="pg-btn-primary" disabled={savingMain}>
            {savingMain ? 'Saving...' : 'Save Default Account'}
          </button>
        </div>
      </form>

      {/* Section 2: Per-Hotel Direct Razorpay Accounts */}
      <div className="pg-card">
        <div className="pg-card-head">
          <h2>Sub-Hotel Direct Razorpay Accounts</h2>
          <div className="pg-search-box">
            <Search size={15} />
            <input
              type="text"
              placeholder="Search sub-hotels..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            />
          </div>
        </div>

        <div className="pg-table-scroll">
          <table className="pg-table">
            <thead>
              <tr>
                <th>Sub-Hotel</th>
                <th>Key ID</th>
                <th>Status</th>
                <th>Mode</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loadingHotels ? (
                <tr><td colSpan={5} style={{ textAlign: 'center', padding: '24px' }}>Loading...</td></tr>
              ) : hotels.length === 0 ? (
                <tr><td colSpan={5} style={{ textAlign: 'center', padding: '24px' }}>No hotels found.</td></tr>
              ) : hotels.map((h) => {
                const rzp = h.razorpay || {};
                return (
                  <tr key={h.guestHouseId}>
                    <td>
                      <div className="pg-hotel-name">
                        <Building2 size={16} />
                        <span>{h.guestHouseName}</span>
                      </div>
                    </td>
                    <td><code>{rzp.maskedKeyId || 'Using Org Default'}</code></td>
                    <td>
                      {rzp.isConfigured ? (
                        <button
                          type="button"
                          onClick={() => handleToggleHotelEnabled(h)}
                          className={`pg-toggle-pill ${rzp.enabled ? 'on' : 'off'}`}
                        >
                          {rzp.enabled ? 'Dedicated Enabled' : 'Disabled (Fallback)'}
                        </button>
                      ) : (
                        <span className="pg-badge pg-badge-not_configured">Org Default</span>
                      )}
                    </td>
                    <td>{rzp.enabled && rzp.isConfigured ? 'Direct Hotel Account' : 'Organization Account'}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="pg-actions">
                        <button
                          type="button"
                          className="pg-btn-sm"
                          onClick={() => openHotelModal(h)}
                        >
                          <Settings size={13} /> Configure Keys
                        </button>
                        {rzp.isConfigured && (
                          <button
                            type="button"
                            className="pg-icon-btn"
                            title="Test Hotel Connection"
                            onClick={() => handleTestHotel(h.guestHouseId)}
                          >
                            <RefreshCw size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="pg-pagination">
          <span>Total: {total}</span>
          <div className="pg-pagination-controls">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              <ChevronLeft size={15} />
            </button>
            <span>Page {page} of {totalPages}</span>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* Modal: Configure Sub-Hotel Razorpay Keys */}
      {editingHotel && (
        <div className="pg-modal-backdrop" role="dialog" aria-modal="true">
          <form className="pg-modal pg-modal-sm" onSubmit={handleSaveHotel}>
            <div className="pg-modal-head">
              <h3>{editingHotel.guestHouseName} — Razorpay Keys</h3>
              <button type="button" onClick={() => setEditingHotel(null)}><X size={18} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <label className="pg-checkbox">
                <input
                  type="checkbox"
                  checked={hotelForm.enabled}
                  onChange={(e) => setHotelForm({ ...hotelForm, enabled: e.target.checked })}
                />
                <span>Use dedicated Razorpay account for this sub-hotel</span>
              </label>

              <div className="pg-field">
                <label>Key ID</label>
                <input
                  type="text"
                  placeholder={editingHotel.razorpay?.maskedKeyId || 'rzp_test_... or rzp_live_...'}
                  value={hotelForm.keyId}
                  onChange={(e) => setHotelForm({ ...hotelForm, keyId: e.target.value })}
                />
              </div>

              <div className="pg-field">
                <label>Key Secret</label>
                <input
                  type="password"
                  placeholder={editingHotel.razorpay?.isConfigured ? '•••••••••••• (leave blank to keep)' : 'Enter Key Secret'}
                  value={hotelForm.keySecret}
                  onChange={(e) => setHotelForm({ ...hotelForm, keySecret: e.target.value })}
                />
              </div>

              <div className="pg-field">
                <label>Webhook Secret</label>
                <input
                  type="password"
                  placeholder={editingHotel.razorpay?.hasWebhookSecret ? '•••••••••••• (leave blank to keep)' : 'Enter Webhook Secret'}
                  value={hotelForm.webhookSecret}
                  onChange={(e) => setHotelForm({ ...hotelForm, webhookSecret: e.target.value })}
                />
              </div>

              <div className="pg-webhook-box">
                <span>Hotel Webhook URL:</span>
                <code>{`${baseApiUrl}${editingHotel.razorpay?.webhookPath || ''}`}</code>
                <button
                  type="button"
                  className="pg-icon-btn"
                  title="Copy Webhook URL"
                  onClick={() => {
                    navigator.clipboard?.writeText(`${baseApiUrl}${editingHotel.razorpay?.webhookPath || ''}`);
                    toast.success('Hotel Webhook URL copied');
                  }}
                >
                  <Copy size={14} />
                </button>
              </div>
            </div>
            <div className="pg-modal-foot">
              <button type="button" className="pg-btn-secondary" onClick={() => setEditingHotel(null)}>Cancel</button>
              <button type="submit" className="pg-btn-primary" disabled={savingHotel}>
                {savingHotel ? 'Saving...' : 'Save Hotel Keys'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
