import React, { useEffect, useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import ConfirmDeleteModal from "../components/ConfirmDeleteModal";
import { toast } from "react-toastify";
import api from "../../utils/api";
import { getStoredUser } from "../../utils/auth";
import { 
  Building2, 
  MapPin, 
  Hash, 
  Activity, 
  Settings, 
  Edit2, 
  Trash2, 
  SlidersHorizontal, 
  Power,
  Search,
  X,
  Plus
} from "lucide-react";
import DynamicTable, { StatusBadge, ActionButton } from "../../components/DynamicTable";

const GuestHouseManagement = () => {
  const navigate = useNavigate();
  const user = getStoredUser();
  const isHotelAdmin = user?.role === 'HOTEL_ADMIN' || user?.role === 'HOTEL-ADMIN';
  const assignedId = user?.assignedGuestHouseId;

  const [guestHouses, setGuestHouses] = useState([]);
  const [ghToDelete, setGhToDelete] = useState(null);
  const [subUsage, setSubUsage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  const fetchGuestHouses = async () => {
    try {
      setLoading(true);
      const res = await api.post("/api/guesthouses/list");
      let list = Array.isArray(res.data) ? res.data : res.data.guestHouses || [];
      if (isHotelAdmin && assignedId) {
        list = list.filter(g => String(g.guestHouseId) === String(assignedId) || String(g._id) === String(assignedId));
      }
      setGuestHouses(list);
    } catch (err) {
      console.error(err);
      setGuestHouses([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchSubUsage = async () => {
    try {
      const res = await api.post("/api/subscription/usage");
      setSubUsage(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchGuestHouses();
    fetchSubUsage();
  }, []);

  const planName = subUsage?.plan || 'BASIC';
  const maxHotels = subUsage?.limits?.maxHotels ?? 1;
  const currentHotels = guestHouses.length;
  const isLimitReached = currentHotels >= maxHotels;
  const hoverMessage = isLimitReached
    ? `Subscription limit reached: Your ${planName} plan allows a maximum of ${maxHotels} hotel(s). Please upgrade your plan.`
    : '';

  const toggleMaintenance = async (id) => {
    try {
      await api.patch(`/api/guesthouses/${id}/maintenance`);
      fetchGuestHouses();
      fetchSubUsage();
    } catch (err) {
      console.error(err);
      const msg = err?.response?.data?.message || err?.response?.data?.error || "Failed to toggle maintenance mode";
      toast.error(msg);
    }
  };

  const handleDelete = async (id) => {
    const prev = guestHouses;
    setGuestHouses((list) => list.filter((g) => g.guestHouseId !== id));
    try {
      await api.delete(`/api/guesthouses/${id}`);
      toast.success("Hotel deleted successfully");
    } catch (err) {
      setGuestHouses(prev);
      const msg = err?.response?.data?.message || err?.response?.data?.error || "Failed to delete";
      toast.error(msg);
    } finally {
      fetchGuestHouses();
      fetchSubUsage();
    }
  };

  // Filtered dataset based on status filter dropdown
  const filteredGuestHouses = useMemo(() => {
    return guestHouses.filter((gh) => {
      if (statusFilter === 'active') return !gh.maintenance;
      if (statusFilter === 'maintenance') return Boolean(gh.maintenance);
      return true;
    });
  }, [guestHouses, statusFilter]);

  // Column definitions matching the reference design layout
  const columns = useMemo(() => [
    {
      key: 'guestHouseId',
      header: 'Hotel ID',
      icon: <Hash size={13} />,
      width: '120px',
      align: 'left',
      render: (gh) => (
        <code style={{ fontSize: '12px', fontWeight: '700', color: '#475569' }}>
          {gh.guestHouseId}
        </code>
      ),
    },
    {
      key: 'guestHouseName',
      header: 'Hotel Name',
      icon: <Building2 size={13} />,
      minWidth: '200px',
      align: 'left',
      render: (gh) => (
        <span style={{ fontWeight: '600', color: '#0f172a' }}>
          {gh.guestHouseName}
        </span>
      ),
    },
    {
      key: 'location',
      header: 'Location',
      icon: <MapPin size={13} />,
      minWidth: '150px',
      align: 'left',
      render: (gh) => (
        <span style={{ color: '#334155' }}>
          {gh.location?.city ? `${gh.location.city}, ${gh.location.state}` : '—'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      icon: <Activity size={13} />,
      width: '140px',
      align: 'center',
      render: (gh) => (
        <StatusBadge 
          status={gh.maintenance ? 'maintenance' : 'active'} 
          label={gh.maintenance ? 'Maintenance' : 'Active'} 
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      icon: <Settings size={13} />,
      align: 'right',
      width: '260px',
      minWidth: '260px',
      render: (gh) => (
        <div className="dt-actions-group" style={{ justifyContent: 'flex-end' }}>
          <ActionButton
            icon={<Edit2 size={13} />}
            label="Edit"
            variant="edit"
            onClick={() => navigate('/super-admin/add-hotel', { state: { hotel: gh } })}
          />
          {(gh.dynamicPricing || gh.dynamicRoomPrice) && (
            <ActionButton
              icon={<SlidersHorizontal size={13} />}
              label="Pricing"
              onClick={() => navigate(`/super-admin/dynamic-pricing/${gh.guestHouseId || gh._id}`, { state: { hotel: gh } })}
            />
          )}
          <ActionButton
            icon={<Power size={13} />}
            label={gh.maintenance ? 'Activate' : 'Maintenance'}
            variant="toggle"
            onClick={() => toggleMaintenance(gh.guestHouseId)}
          />
          {!isHotelAdmin && (
            <ActionButton
              icon={<Trash2 size={13} />}
              label="Delete"
              variant="delete"
              onClick={() => setGhToDelete(gh.guestHouseId)}
            />
          )}
        </div>
      ),
    },
  ], [isHotelAdmin, navigate]);

  return (
    <div className="page-root">
      {/* Header */}
      <div className="page-header-row">
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
          <h1 className="page-title">Hotel Management</h1>
          {subUsage && (
            <span style={{ fontSize: '0.82rem', color: '#64748b', fontWeight: '500' }}>
              Plan: <strong style={{ color: '#1e293b' }}>{planName}</strong> ({currentHotels}/{maxHotels} Hotels)
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {/* Status Filter */}
          <select
            className="dynamic-table-filter-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="maintenance">Maintenance Only</option>
          </select>

          {/* Search Box */}
          <div className="dynamic-table-search-box">
            <Search size={15} className="dynamic-table-search-icon" />
            <input
              type="text"
              className="dynamic-table-search-input"
              placeholder="Search hotels..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                className="dynamic-table-search-clear"
                onClick={() => setSearch('')}
                title="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Add Hotel Button */}
          {!isHotelAdmin && (
            <button 
              type="button"
              className="btn-primary-cta" 
              onClick={() => navigate('/super-admin/add-hotel')}
              disabled={isLimitReached}
              title={hoverMessage}
              style={{ 
                padding: '8px 16px', 
                fontSize: '0.875rem', 
                ...(isLimitReached ? { opacity: 0.5, cursor: 'not-allowed' } : {}) 
              }}
            >
              <Plus size={16} />
              Add Hotel {isLimitReached && `(${currentHotels}/${maxHotels})`}
            </button>
          )}
        </div>
      </div>

      {/* Refined Dynamic Table Component */}
      <DynamicTable
        columns={columns}
        data={filteredGuestHouses}
        keyField="guestHouseId"
        loading={loading}
        emptyMessage="No hotels found matching your search or filters."
        searchable={false}
        searchValue={search}
        searchFields={['guestHouseId', 'guestHouseName', 'location.city', 'location.state']}
      />

      {ghToDelete && (
        <ConfirmDeleteModal
          isOpen={!!ghToDelete}
          title="Delete Hotel"
          message="Are you sure you want to delete this hotel? This action will permanently remove all associated rooms and beds."
          onConfirm={() => {
            handleDelete(ghToDelete);
            setGhToDelete(null);
          }}
          onClose={() => setGhToDelete(null)}
        />
      )}
    </div>
  );
};

export default GuestHouseManagement;
