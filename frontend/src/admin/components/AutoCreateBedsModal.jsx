import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import '../styles/bedFormModal.css';

const AutoCreateBedsModal = ({
  isOpen,
  onClose,
  onConfirm,
  roomNumber,
  neededCount,
  bedConfigs = [],
  isSubmitting = false,
}) => {
  const bedTypes = useMemo(() => {
    const types = (bedConfigs || [])
      .map((c) => (typeof c === 'string' ? c : c?.bedType))
      .filter(Boolean);
    return Array.from(new Set(types));
  }, [bedConfigs]);

  const [selectedBedType, setSelectedBedType] = useState('');

  useEffect(() => {
    if (isOpen) {
      setSelectedBedType(bedTypes[0] || '');
    }
  }, [isOpen, bedTypes]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!selectedBedType || isSubmitting) return;
    onConfirm(selectedBedType);
  };

  return (
    <div
      className="modal-backdrop"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        className="modal-container"
        style={{ maxWidth: '400px' }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="auto-create-beds-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              backgroundColor: '#eff6ff',
              color: '#2563eb',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
            aria-hidden="true"
          >
            <Sparkles size={18} />
          </div>
          <h2 id="auto-create-beds-title" className="modal-title" style={{ marginBottom: 0, fontSize: '1.15rem' }}>
            Auto Create Beds
          </h2>
        </div>

        <p style={{ fontSize: '0.9rem', color: '#475569', lineHeight: 1.5, marginBottom: '16px' }}>
          Create <strong>{neededCount}</strong> {neededCount === 1 ? 'bed' : 'beds'} automatically for{' '}
          <strong>Room {roomNumber}</strong>?
        </p>

        <form onSubmit={handleSubmit} className="bed-form">
          <div className="form-group">
            <label htmlFor="auto-create-bed-type">Bed Type</label>
            {bedTypes.length === 0 ? (
              <p style={{ color: '#dc2626', fontSize: '13px', margin: 0, lineHeight: 1.4 }}>
                No bed types configured yet. Open <strong>Bed Config</strong> to add a bed type first.
              </p>
            ) : (
              <select
                id="auto-create-bed-type"
                value={selectedBedType}
                onChange={(e) => setSelectedBedType(e.target.value)}
                disabled={isSubmitting}
                required
              >
                {bedTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="bed-form-buttons">
            <button
              type="button"
              className="btn cancel"
              disabled={isSubmitting}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn submit"
              disabled={bedTypes.length === 0 || !selectedBedType || isSubmitting}
              style={bedTypes.length === 0 || isSubmitting ? { opacity: 0.65, cursor: 'not-allowed' } : undefined}
            >
              {isSubmitting ? 'Creating...' : 'Create Beds'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AutoCreateBedsModal;
