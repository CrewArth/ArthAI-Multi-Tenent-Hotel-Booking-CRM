import React, { useState } from 'react';
import { KeyRound, Copy, Check, X, Shield, UserCheck } from 'lucide-react';

export default function HotelCredentialsModal({ credentials, hotelName, onClose }) {
  const [copiedKey, setCopiedKey] = useState(null);

  if (!credentials) return null;

  const handleCopy = (text, key) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleCopyAll = () => {
    const text = `=== Credentials for ${hotelName || 'New Hotel'} ===\n\n` +
      `[Hotel Admin - General Manager]\n` +
      `Username: ${credentials.hotelAdmin?.username}\n` +
      `Email: ${credentials.hotelAdmin?.email}\n` +
      `Password: ${credentials.hotelAdmin?.password}\n\n` +
      `[Admin - Front Desk / Operations]\n` +
      `Username: ${credentials.admin?.username}\n` +
      `Email: ${credentials.admin?.email}\n` +
      `Password: ${credentials.admin?.password}\n`;

    navigator.clipboard.writeText(text);
    setCopiedKey('all');
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.6)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 99999,
        padding: '16px',
        boxSizing: 'border-box',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '14px',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          border: '1px solid #e2e8f0',
          width: '100%',
          maxWidth: '520px',
          padding: '24px 28px',
          position: 'relative',
          maxHeight: '90vh',
          overflowY: 'auto',
          boxSizing: 'border-box',
          fontFamily: "'Google Sans', 'Lato', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        }}
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          style={{
            position: 'absolute',
            top: '18px',
            right: '18px',
            background: 'transparent',
            border: 'none',
            color: '#64748b',
            cursor: 'pointer',
            padding: '4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: '6px',
          }}
          title="Close"
        >
          <X size={20} />
        </button>

        {/* Modal Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
          <div
            style={{
              background: '#eff6ff',
              color: '#2563eb',
              padding: '10px',
              borderRadius: '10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <KeyRound size={26} color="#2563eb" />
          </div>
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: '800', color: '#0f172a', margin: 0 }}>
              Hotel Credentials Generated
            </h2>
            <div style={{ fontSize: '13px', fontWeight: '700', color: '#2563eb', marginTop: '2px' }}>
              {hotelName}
            </div>
          </div>
        </div>

        {/* Content Container */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '22px' }}>
          {/* Hotel Admin Card */}
          {credentials.hotelAdmin && (
            <div
              style={{
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '10px',
                padding: '14px 16px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  marginBottom: '10px',
                  color: '#7c3aed',
                  fontSize: '12px',
                  fontWeight: '700',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                <Shield size={16} />
                <span>Hotel Admin</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {/* Username */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '6px',
                    padding: '7px 12px',
                  }}
                >
                  <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>Username:</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <code style={{ fontSize: '13px', color: '#0f172a', fontWeight: '700' }}>
                      {credentials.hotelAdmin.username}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(credentials.hotelAdmin.username, 'ha_user')}
                      style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px', color: '#64748b' }}
                      title="Copy username"
                    >
                      {copiedKey === 'ha_user' ? <Check size={15} color="#16a34a" /> : <Copy size={15} />}
                    </button>
                  </div>
                </div>

                {/* Email */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '6px',
                    padding: '7px 12px',
                  }}
                >
                  <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>Email:</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <code style={{ fontSize: '13px', color: '#0f172a', fontWeight: '700' }}>
                      {credentials.hotelAdmin.email}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(credentials.hotelAdmin.email, 'ha_email')}
                      style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px', color: '#64748b' }}
                      title="Copy email"
                    >
                      {copiedKey === 'ha_email' ? <Check size={15} color="#16a34a" /> : <Copy size={15} />}
                    </button>
                  </div>
                </div>

                {/* Password */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '6px',
                    padding: '7px 12px',
                  }}
                >
                  <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>Password:</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <code style={{ fontSize: '13px', color: '#7c3aed', fontWeight: '800' }}>
                      {credentials.hotelAdmin.password}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(credentials.hotelAdmin.password, 'ha_pass')}
                      style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px', color: '#64748b' }}
                      title="Copy password"
                    >
                      {copiedKey === 'ha_pass' ? <Check size={15} color="#16a34a" /> : <Copy size={15} />}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Front Desk Admin Card */}
          {credentials.admin && (
            <div
              style={{
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '10px',
                padding: '14px 16px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  marginBottom: '10px',
                  color: '#059669',
                  fontSize: '12px',
                  fontWeight: '700',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                <UserCheck size={16} />
                <span>Admin</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {/* Username */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '6px',
                    padding: '7px 12px',
                  }}
                >
                  <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>Username:</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <code style={{ fontSize: '13px', color: '#0f172a', fontWeight: '700' }}>
                      {credentials.admin.username}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(credentials.admin.username, 'adm_user')}
                      style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px', color: '#64748b' }}
                      title="Copy username"
                    >
                      {copiedKey === 'adm_user' ? <Check size={15} color="#16a34a" /> : <Copy size={15} />}
                    </button>
                  </div>
                </div>

                {/* Email */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '6px',
                    padding: '7px 12px',
                  }}
                >
                  <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>Email:</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <code style={{ fontSize: '13px', color: '#0f172a', fontWeight: '700' }}>
                      {credentials.admin.email}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(credentials.admin.email, 'adm_email')}
                      style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px', color: '#64748b' }}
                      title="Copy email"
                    >
                      {copiedKey === 'adm_email' ? <Check size={15} color="#16a34a" /> : <Copy size={15} />}
                    </button>
                  </div>
                </div>

                {/* Password */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '6px',
                    padding: '7px 12px',
                  }}
                >
                  <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>Password:</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <code style={{ fontSize: '13px', color: '#059669', fontWeight: '800' }}>
                      {credentials.admin.password}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(credentials.admin.password, 'adm_pass')}
                      style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px', color: '#64748b' }}
                      title="Copy password"
                    >
                      {copiedKey === 'adm_pass' ? <Check size={15} color="#16a34a" /> : <Copy size={15} />}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div style={{ display: 'flex', gap: '12px' }}>
          <button
            type="button"
            onClick={handleCopyAll}
            style={{
              flex: 1,
              padding: '10px 16px',
              backgroundColor: '#f1f5f9',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              color: '#334155',
              fontSize: '13px',
              fontWeight: '700',
              cursor: 'pointer',
              transition: 'background-color 0.15s ease',
            }}
          >
            {copiedKey === 'all' ? 'Copied to Clipboard!' : 'Copy All Credentials'}
          </button>
          <button
            type="button"
            onClick={onClose}
            style={{
              flex: 1,
              padding: '10px 16px',
              backgroundColor: '#2563eb',
              border: 'none',
              borderRadius: '8px',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: '700',
              cursor: 'pointer',
              transition: 'background-color 0.15s ease',
            }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
