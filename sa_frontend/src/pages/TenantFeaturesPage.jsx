import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Bot, MessageSquare, CreditCard, Save } from 'lucide-react';
import { saTenantApi } from '../api/saApi';

export const TenantFeaturesPage = () => {
  const { tenantId } = useParams();
  const navigate = useNavigate();

  const [tenantName, setTenantName] = useState(tenantId);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [features, setFeatures] = useState({
    ai_chatbot_enabled: false,
    whatsapp_enabled: false,
    online_payment_enabled: false,
  });

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    saTenantApi.getTenant(tenantId)
      .then((res) => {
        if (!mounted) return;
        const t = res.data?.tenant;
        if (t) {
          setTenantName(t.name || t.tenantId);
          setFeatures({
            ai_chatbot_enabled: Boolean(t.config?.ai_chatbot_enabled),
            whatsapp_enabled: Boolean(t.config?.whatsapp_enabled),
            online_payment_enabled: Boolean(t.config?.online_payment_enabled),
          });
        }
      })
      .catch((err) => {
        if (mounted) {
          setFeedback({ type: 'error', text: err.response?.data?.message || 'Failed to load hotel features' });
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => { mounted = false; };
  }, [tenantId]);

  const handleToggle = (key) => {
    setFeatures((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await saTenantApi.updateFeatures(tenantId, features);
      setFeedback({ type: 'success', text: 'Hotel feature flags updated successfully.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Failed to save features' });
    } finally {
      setSaving(false);
    }
  };

  const featureRows = [
    {
      key: 'ai_chatbot_enabled',
      title: 'AI Chatbot & Knowledge Base',
      badge: 'Active Feature',
      badgeBg: '#dcfce7',
      badgeColor: '#166534',
      icon: Bot,
    },
    {
      key: 'online_payment_enabled',
      title: 'Online Payments (Razorpay)',
      badge: 'Active Feature',
      badgeBg: '#dcfce7',
      badgeColor: '#166534',
      icon: CreditCard,
    },
    {
      key: 'whatsapp_enabled',
      title: 'WhatsApp Notifications',
      badge: 'Not Implemented Yet',
      badgeBg: '#fef9c3',
      badgeColor: '#854d0e',
      icon: MessageSquare,
    },
  ];

  return (
    <div style={{ padding: '28px 32px', maxWidth: '860px', margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '22px', gap: '12px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            type="button"
            onClick={() => navigate('/')}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px',
              padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1',
              background: '#ffffff', color: '#334155', fontWeight: '700', fontSize: '13px', cursor: 'pointer',
            }}
          >
            <ArrowLeft size={15} /> Back
          </button>
          <h1 style={{ fontSize: '22px', fontWeight: '800', color: '#0f172a', margin: 0 }}>
            {tenantName} — Features
          </h1>
        </div>

        <button
          type="button"
          disabled={loading || saving}
          onClick={handleSave}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: '8px',
            padding: '10px 18px', borderRadius: '8px', border: 'none',
            background: '#2563eb', color: '#ffffff', fontWeight: '700', fontSize: '14px',
            cursor: loading || saving ? 'not-allowed' : 'pointer',
            opacity: loading || saving ? 0.65 : 1,
          }}
        >
          <Save size={16} />
          {saving ? 'Saving...' : 'Save Features'}
        </button>
      </div>

      {feedback && (
        <div
          style={{
            padding: '12px 16px', borderRadius: '8px', marginBottom: '18px',
            fontSize: '13px', fontWeight: '600',
            background: feedback.type === 'error' ? '#fef2f2' : '#f0fdf4',
            color: feedback.type === 'error' ? '#b91c1c' : '#166534',
            border: `1px solid ${feedback.type === 'error' ? '#fecaca' : '#bbf7d0'}`,
          }}
        >
          {feedback.text}
        </div>
      )}

      <div className="panel-card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {loading ? (
          <div style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>Loading features...</div>
        ) : featureRows.map(({ key, title, badge, badgeBg, badgeColor, icon: Icon }) => {
          const enabled = Boolean(features[key]);
          return (
            <div
              key={key}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '16px 18px', borderRadius: '10px', border: '1px solid #e2e8f0', background: '#f8fafc',
                gap: '12px', flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ background: '#eff6ff', padding: '10px', borderRadius: '10px', color: '#2563eb', display: 'flex' }}>
                  <Icon size={20} />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '15px', fontWeight: '700', color: '#0f172a' }}>{title}</span>
                  <span style={{
                    padding: '3px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: '700',
                    background: badgeBg, color: badgeColor,
                  }}>
                    {badge}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleToggle(key)}
                style={{
                  padding: '7px 16px', borderRadius: '999px', fontSize: '12px', fontWeight: '700',
                  cursor: 'pointer',
                  background: enabled ? '#dcfce7' : '#ffffff',
                  color: enabled ? '#15803d' : '#64748b',
                  border: enabled ? '1px solid #86efac' : '1px solid #cbd5e1',
                }}
              >
                {enabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
