import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { toast } from 'react-toastify';
import { Sliders, Building2, CheckCircle2, XCircle } from 'lucide-react';
import api from '../../utils/api';
import HotelCredentialsModal from '../components/HotelCredentialsModal';

const AddHotelPage = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const initialHotelData = location.state?.hotel || null;
  const isEditMode = Boolean(initialHotelData);

  const [activeTab, setActiveTab] = useState('details'); // 'details' | 'features'

  const [formData, setFormData] = useState({
    guestHouseName: '',
    city: '',
    state: '',
    description: '',
    image: null,
    previewImage: '',
    dynamicPricing: false,
  });

  const [submitting, setSubmitting] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState(null);
  const [createdHotelName, setCreatedHotelName] = useState('');
  const [showCredentialsModal, setShowCredentialsModal] = useState(false);

  useEffect(() => {
    if (initialHotelData) {
      const ghId = initialHotelData.guestHouseId || initialHotelData._id;
      setFormData({
        guestHouseName: initialHotelData.guestHouseName || '',
        city: initialHotelData.location?.city || '',
        state: initialHotelData.location?.state || '',
        description: initialHotelData.description || '',
        image: null,
        previewImage: initialHotelData.image || '',
        dynamicPricing: Boolean(initialHotelData.dynamicPricing || initialHotelData.dynamicRoomPrice),
      });

      if (ghId) {
        api.post('/api/dynamic-pricing/config-status', { guestHouseId: ghId })
          .then((res) => {
            if (res.data?.dynamicRoomPrice !== undefined) {
              setFormData((prev) => ({
                ...prev,
                dynamicPricing: Boolean(res.data.dynamicRoomPrice),
              }));
            }
          })
          .catch((err) => {
            console.error('Failed to sync hotel dynamic pricing status:', err);
          });
      }
    }
  }, [initialHotelData]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleToggleDynamicPricing = () => {
    setFormData((prev) => ({
      ...prev,
      dynamicPricing: !prev.dynamicPricing,
    }));
  };

  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setFormData((prev) => ({
        ...prev,
        image: file,
        previewImage: URL.createObjectURL(file),
      }));
    }
  };

  const handleRemoveImage = () => {
    setFormData((prev) => ({
      ...prev,
      image: null,
      previewImage: '',
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.guestHouseName.trim() || !formData.city.trim() || !formData.state.trim()) {
      toast.error('Please fill in all required hotel details (Name, City, State)');
      setActiveTab('details');
      return;
    }

    setSubmitting(true);

    const payload = new FormData();
    payload.append('guestHouseName', formData.guestHouseName.trim());
    payload.append(
      'location',
      JSON.stringify({
        city: formData.city.trim(),
        state: formData.state.trim(),
      })
    );
    payload.append('description', formData.description.trim());
    payload.append('dynamicPricing', formData.dynamicPricing);

    if (formData.image) {
      payload.append('image', formData.image);
    }

    try {
      if (isEditMode) {
        await api.put(`/api/guesthouses/${initialHotelData.guestHouseId}`, payload);
        toast.success('Hotel updated successfully!');
        navigate('/super-admin/hotel');
      } else {
        const res = await api.post('/api/guesthouses', payload);
        toast.success('Hotel created successfully!');
        if (res.data?.generatedCredentials) {
          setCreatedCredentials(res.data.generatedCredentials);
          setCreatedHotelName(formData.guestHouseName.trim());
          setShowCredentialsModal(true);
        } else {
          navigate('/super-admin/hotel');
        }
      }
    } catch (err) {
      console.error(err);
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        (isEditMode ? 'Error updating Hotel' : 'Error creating Hotel');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page-root">
      {/* Page Header */}
      <div className="page-header-row">
        <div>
          <h1 className="page-title">{isEditMode ? 'Edit Hotel' : 'Add New Hotel'}</h1>
        </div>
        <button
          className="btn-action view"
          onClick={() => navigate('/super-admin/hotel')}
          style={{ padding: '8px 16px', fontSize: '0.875rem' }}
        >
          ← Back to Hotel List
        </button>
      </div>

      {/* Main Form Container */}
      <div className="panel-card" style={{ padding: '28px 32px', background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
        
        {/* Tab Navigation for Edit Mode */}
        {isEditMode && (
          <div
            style={{
              display: 'flex',
              gap: '6px',
              borderBottom: '1px solid #e2e8f0',
              marginBottom: '24px',
            }}
          >
            <button
              type="button"
              onClick={() => setActiveTab('details')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 20px',
                fontSize: '0.9rem',
                fontWeight: activeTab === 'details' ? 600 : 500,
                color: activeTab === 'details' ? '#2563eb' : '#64748b',
                background: 'transparent',
                border: 'none',
                borderBottom: activeTab === 'details' ? '2px solid #2563eb' : '2px solid transparent',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <Building2 size={16} />
              Hotel Details
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('features')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 20px',
                fontSize: '0.9rem',
                fontWeight: activeTab === 'features' ? 600 : 500,
                color: activeTab === 'features' ? '#2563eb' : '#64748b',
                background: 'transparent',
                border: 'none',
                borderBottom: activeTab === 'features' ? '2px solid #2563eb' : '2px solid transparent',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <Sliders size={16} />
              Hotel Features
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} encType="multipart/form-data">
          
          {/* Tab 1: Hotel Details */}
          <div style={{ display: (!isEditMode || activeTab === 'details') ? 'grid' : 'none', gridTemplateColumns: '1fr 1fr', gap: '18px' }}>
            
            {/* Hotel Name */}
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                Hotel Name <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input
                type="text"
                name="guestHouseName"
                value={formData.guestHouseName}
                onChange={handleChange}
                placeholder="e.g. Arth.AI Grand Hotel"
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  fontSize: '0.925rem',
                  outline: 'none',
                }}
              />
            </div>

            {/* City */}
            <div>
              <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                City <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input
                type="text"
                name="city"
                value={formData.city}
                onChange={handleChange}
                placeholder="e.g. Vadodara"
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  fontSize: '0.925rem',
                  outline: 'none',
                }}
              />
            </div>

            {/* State */}
            <div>
              <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                State <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input
                type="text"
                name="state"
                value={formData.state}
                onChange={handleChange}
                placeholder="e.g. Gujarat"
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  fontSize: '0.925rem',
                  outline: 'none',
                }}
              />
            </div>

            {/* Description */}
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                Description (optional)
              </label>
              <textarea
                name="description"
                value={formData.description}
                onChange={handleChange}
                placeholder="Brief details about facilities, amenities..."
                rows={3}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  fontSize: '0.925rem',
                  outline: 'none',
                  resize: 'vertical',
                }}
              />
            </div>

            {/* Image Upload & Preview */}
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                Hotel Banner Image (optional)
              </label>
              
              <div
                style={{
                  border: '2px dashed #cbd5e1',
                  borderRadius: '10px',
                  padding: '16px',
                  textAlign: 'center',
                  background: '#f8fafc',
                  cursor: 'pointer',
                  position: 'relative',
                }}
              >
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageChange}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: '100%',
                    opacity: 0,
                    cursor: 'pointer',
                  }}
                />
                <div style={{ fontSize: '0.875rem', color: '#64748b' }}>
                  <strong>Click to upload</strong> or drag and drop an image file
                  <p style={{ fontSize: '0.78rem', color: '#94a3b8', margin: '4px 0 0' }}>PNG, JPG, WebP up to 5 MB</p>
                </div>
              </div>

              {formData.previewImage && (
                <div style={{ marginTop: '12px', display: 'flex', alignItems: 'center', gap: '14px', background: '#f1f5f9', padding: '10px 14px', borderRadius: '8px' }}>
                  <img
                    src={formData.previewImage}
                    alt="Preview"
                    style={{ width: '90px', height: '54px', objectFit: 'cover', borderRadius: '6px' }}
                  />
                  <div style={{ flex: 1, overflow: 'hidden' }}>
                    <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1e293b', display: 'block', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                      {formData.image ? formData.image.name : 'Current Hotel Image'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn-action reject"
                    onClick={handleRemoveImage}
                    style={{ padding: '6px 12px', fontSize: '0.85rem' }}
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>

          </div>

          {/* Tab 2: Hotel Features */}
          {isEditMode && (
            <div style={{ display: activeTab === 'features' ? 'flex' : 'none', flexDirection: 'column', gap: '16px' }}>
              <div
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  padding: '20px 24px',
                  background: '#f8fafc',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '24px',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ fontSize: '1rem', fontWeight: 600, color: '#0f172a' }}>
                      Dynamic Pricing
                    </span>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '2px 8px',
                        borderRadius: '12px',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        background: formData.dynamicPricing ? '#dcfce7' : '#f1f5f9',
                        color: formData.dynamicPricing ? '#15803d' : '#64748b',
                      }}
                    >
                      {formData.dynamicPricing ? (
                        <>
                          <CheckCircle2 size={12} /> Enabled
                        </>
                      ) : (
                        <>
                          <XCircle size={12} /> Disabled
                        </>
                      )}
                    </span>
                  </div>
                </div>

                <label
                  style={{
                    position: 'relative',
                    display: 'inline-block',
                    width: '48px',
                    height: '26px',
                    flexShrink: 0,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={formData.dynamicPricing}
                    onChange={handleToggleDynamicPricing}
                    style={{ opacity: 0, width: 0, height: 0 }}
                  />
                  <span
                    style={{
                      position: 'absolute',
                      cursor: 'pointer',
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      backgroundColor: formData.dynamicPricing ? '#2563eb' : '#cbd5e1',
                      transition: '0.2s',
                      borderRadius: '26px',
                    }}
                  >
                    <span
                      style={{
                        position: 'absolute',
                        height: '20px',
                        width: '20px',
                        left: formData.dynamicPricing ? '24px' : '3px',
                        bottom: '3px',
                        backgroundColor: '#ffffff',
                        transition: '0.2s',
                        borderRadius: '50%',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                      }}
                    />
                  </span>
                </label>
              </div>
            </div>
          )}

          {/* Form Action Buttons */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '24px', borderTop: '1px solid #e2e8f0', paddingTop: '18px' }}>
            <button
              type="button"
              className="btn-secondary-cta"
              onClick={() => navigate('/super-admin/hotel')}
              style={{ padding: '9px 20px', fontSize: '0.9rem' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary-cta"
              disabled={submitting}
              style={{ padding: '9px 24px', fontSize: '0.9rem' }}
            >
              {submitting
                ? isEditMode ? 'Updating Hotel...' : 'Creating Hotel...'
                : isEditMode ? 'Update Hotel' : 'Create Hotel'}
            </button>
          </div>
        </form>
      </div>

      {showCredentialsModal && (
        <HotelCredentialsModal
          credentials={createdCredentials}
          hotelName={createdHotelName}
          onClose={() => {
            setShowCredentialsModal(false);
            navigate('/super-admin/hotel');
          }}
        />
      )}
    </div>
  );
};

export default AddHotelPage;
