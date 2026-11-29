import React, { useCallback, useEffect, useState, useMemo } from 'react';
import BedFormModal from '../components/BedFormModal';
import BedConfigModal from '../components/BedConfigModal';
import AutoCreateBedsModal from '../components/AutoCreateBedsModal';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import { toast } from 'react-toastify';
import api from '../../utils/api';
import { getStoredUser } from '../../utils/auth';
import { 
  Hash, 
  Tag, 
  Activity, 
  Settings, 
  Edit2, 
  Power, 
  Trash2,
  Search,
  X,
  Plus,
  Sparkles,
  SlidersHorizontal
} from 'lucide-react';
import DynamicTable, { StatusBadge, ActionButton } from '../../components/DynamicTable';

const BedManagement = () => {
  const user = getStoredUser();
  const rawAssigned = user?.assignedGuestHouseId;
  const assignedId = typeof rawAssigned === 'object'
    ? (rawAssigned?.guestHouseId || rawAssigned?._id)
    : rawAssigned;
  const isHotelAdmin = user?.role === 'HOTEL_ADMIN' || user?.role === 'HOTEL-ADMIN';
  const isScopedAdmin = isHotelAdmin || (user?.role === 'ADMIN' && Boolean(assignedId));

  const [guestHouses, setGuestHouses] = useState(isScopedAdmin && typeof rawAssigned === 'object' && rawAssigned ? [rawAssigned] : []);
  const [rooms, setRooms]             = useState([]);
  const [beds, setBeds]               = useState([]);
  const [selectedGH, setSelectedGH]   = useState(isScopedAdmin && assignedId ? assignedId : null);
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [selectedBed, setSelectedBed]   = useState(null);
  const [isModalOpen, setIsModalOpen]   = useState(false);
  const [togglingBedId, setTogglingBedId] = useState(null);
  const [bedConfigs, setBedConfigs]     = useState([]);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [autoCreateContext, setAutoCreateContext] = useState(null);
  const [autoCreating, setAutoCreating] = useState(false);
  const [bedToDelete, setBedToDelete]   = useState(null);
  const [loading, setLoading]           = useState(false);
  const [search, setSearch]             = useState('');

  useEffect(() => {
    fetchGuestHouses();
    fetchBedConfigs();
  }, []);

  const fetchBedConfigs = async () => {
    try {
      const res = await api.post('/api/beds/configs/list');
      if (res.data?.configs) setBedConfigs(res.data.configs);
    } catch (err) {
      console.error('Failed to load bed configs:', err);
    }
  };

  const fetchGuestHouses = async () => {
    try {
      const res = await api.post('/api/guesthouses/list');
      let list = Array.isArray(res.data) ? res.data : [];

      if (isScopedAdmin && assignedId) {
        const targetStr = String(assignedId).trim().toLowerCase();
        let assigned = list.filter(
          (g) =>
            String(g.guestHouseId || '').trim().toLowerCase() === targetStr ||
            String(g._id || '').trim().toLowerCase() === targetStr
        );
        if (assigned.length === 0 && typeof rawAssigned === 'object' && rawAssigned) {
          assigned = [rawAssigned];
        }
        list = assigned;
        if (list.length > 0) {
          const targetId = list[0].guestHouseId || list[0]._id;
          setSelectedGH(targetId);
        }
      }
      setGuestHouses(list);
    } catch (err) { console.error(err); }
  };

  const fetchRoomsForGH = async (ghId) => {
    if (!ghId) { setRooms([]); return; }
    try {
      const res = await api.post(`/api/rooms/by-guesthouse`, { guestHouseId: ghId });
      setRooms(res.data.rooms || []);
    } catch { setRooms([]); }
  };

  const fetchBedsForRoom = useCallback(async (roomId) => {
    if (!roomId) { setBeds([]); return; }
    setLoading(true);
    try {
      const res = await api.post(`/api/beds/list`, { roomId });
      setBeds(res.data.beds || []);
    } catch {
      toast.error('Failed to load beds');
      setBeds([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedGH) {
      fetchRoomsForGH(selectedGH);
      setSelectedRoom(null);
      setBeds([]);
    } else {
      setRooms([]);
      setSelectedRoom(null);
      setBeds([]);
    }
  }, [selectedGH]);

  useEffect(() => {
    if (selectedRoom) fetchBedsForRoom(selectedRoom);
    else setBeds([]);
  }, [selectedRoom, fetchBedsForRoom]);

  const handleAdd = async (formData) => {
    try {
      formData.roomId = selectedRoom;
      const res = await api.post('/api/beds', formData);
      toast.success('Bed created');
      setIsModalOpen(false);
      if (Array.isArray(res.data?.beds)) {
        setBeds(res.data.beds);
      } else {
        fetchBedsForRoom(selectedRoom);
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.response?.data?.error || 'Failed to create bed');
    }
  };

  const handleEdit = async (formData) => {
    try {
      const res = await api.put(`/api/beds/${selectedBed._id}`, formData);
      toast.success('Bed updated');
      setIsModalOpen(false);
      setSelectedBed(null);
      if (Array.isArray(res.data?.beds)) {
        setBeds(res.data.beds);
      } else {
        fetchBedsForRoom(selectedRoom);
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.response?.data?.error || 'Failed to update bed');
    }
  };

  const handleDelete = useCallback(async (id) => {
    try {
      const res = await api.delete(`/api/beds/${id}`);
      toast.success('Bed deleted');
      if (Array.isArray(res.data?.beds)) {
        setBeds(res.data.beds);
      } else if (selectedRoom) {
        fetchBedsForRoom(selectedRoom);
      } else {
        setBeds((prev) => prev.filter((b) => b._id !== id));
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.response?.data?.error || 'Failed to delete bed');
    }
  }, [selectedRoom, fetchBedsForRoom]);

  const toggleAvailability = useCallback(async (id, current) => {
    const nextAvailability = !current;
    setBeds((prev) =>
      prev.map((b) => (b._id === id ? { ...b, isAvailable: nextAvailability } : b))
    );
    setTogglingBedId(id);

    try {
      await api.patch(`/api/beds/${id}/availability`, { isAvailable: nextAvailability });
      toast.success(`Bed marked as ${nextAvailability ? 'Available' : 'Booked'}`);
    } catch (err) {
      setBeds((prev) =>
        prev.map((b) => (b._id === id ? { ...b, isAvailable: current } : b))
      );
      toast.error(err?.response?.data?.message || err?.response?.data?.error || 'Failed to update bed');
    } finally {
      setTogglingBedId(null);
    }
  }, []);

  const handleAutoCreate = () => {
    if (!selectedRoom) return;
    const room = rooms.find((r) => String(r._id) === String(selectedRoom));
    if (!room) return;
    const activeBedsCount = beds.filter((b) => b.isActive).length;
    const needed = (room.roomCapacity || 0) - activeBedsCount;
    if (needed <= 0) {
      toast.info('Room already has enough active beds for its capacity.');
      return;
    }
    setAutoCreateContext({
      roomId: selectedRoom,
      roomNumber: room.roomNumber,
      needed,
    });
  };

  const handleConfirmAutoCreate = async (bedType) => {
    if (!autoCreateContext) return;
    setAutoCreating(true);
    try {
      const res = await api.post('/api/beds/auto-create', {
        roomId: autoCreateContext.roomId,
        count: autoCreateContext.needed,
        bedType,
      });
      toast.success(res.data?.message || `Created ${autoCreateContext.needed} beds`);
      setAutoCreateContext(null);
      fetchBedsForRoom(selectedRoom);
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.response?.data?.error || 'Auto-create failed');
    } finally {
      setAutoCreating(false);
    }
  };

  const columns = useMemo(() => [
    {
      key: 'bedNumber',
      header: 'Bed No.',
      icon: <Hash size={13} />,
      width: '140px',
      render: (b) => (
        <span style={{ fontWeight: '700', color: '#0f172a' }}>
          Bed {b.bedNumber}
        </span>
      ),
    },
    {
      key: 'bedType',
      header: 'Bed Type',
      icon: <Tag size={13} />,
      render: (b) => (
        <span style={{ textTransform: 'capitalize', fontWeight: '500' }}>
          {b.bedType || 'Single'}
        </span>
      ),
    },
    {
      key: 'isAvailable',
      header: 'Status',
      icon: <Activity size={13} />,
      width: '140px',
      render: (b) => (
        <StatusBadge 
          status={b.isAvailable ? 'available' : 'inactive'} 
          label={b.isAvailable ? 'Available' : 'Booked'} 
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      icon: <Settings size={13} />,
      align: 'right',
      render: (b) => (
        <div className="dt-actions-group" style={{ justifyContent: 'flex-end' }}>
          <ActionButton
            icon={<Edit2 size={13} />}
            label="Edit"
            variant="edit"
            onClick={() => { setSelectedBed(b); setIsModalOpen(true); }}
          />
          <ActionButton
            icon={<Power size={13} />}
            label={b.isAvailable ? 'Book' : 'Available'}
            variant="toggle"
            disabled={togglingBedId === b._id}
            onClick={() => toggleAvailability(b._id, b.isAvailable)}
          />
          <ActionButton
            icon={<Trash2 size={13} />}
            label="Delete"
            variant="delete"
            onClick={() => setBedToDelete(b)}
          />
        </div>
      ),
    },
  ], [togglingBedId, toggleAvailability]);

  return (
    <div className="page-root">
      {/* Header */}
      <div className="page-header-row">
        <div>
          <h1 className="page-title">Bed Management</h1>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          {/* Hotel Filter */}
          <select
            className="dynamic-table-filter-select"
            value={selectedGH || ''}
            disabled={isHotelAdmin || (isScopedAdmin && Boolean(selectedGH))}
            style={isHotelAdmin || (isScopedAdmin && Boolean(selectedGH)) ? { opacity: 0.85, cursor: 'not-allowed' } : {}}
            onChange={(e) => setSelectedGH(e.target.value || null)}
          >
            <option value="">Select Hotel</option>
            {guestHouses.map((g) => (
              <option key={g.guestHouseId || g._id} value={g.guestHouseId || g._id}>
                {g.guestHouseName}
              </option>
            ))}
          </select>

          {/* Room Filter */}
          <select
            className="dynamic-table-filter-select"
            value={selectedRoom || ''}
            disabled={!selectedGH}
            onChange={(e) => setSelectedRoom(e.target.value || null)}
          >
            <option value="">Select Room</option>
            {rooms.map((r) => (
              <option key={r._id} value={r._id}>
                Room {r.roomNumber} (Cap: {r.roomCapacity})
              </option>
            ))}
          </select>

          {/* Search Box */}
          <div className="dynamic-table-search-box">
            <Search size={15} className="dynamic-table-search-icon" />
            <input
              type="text"
              className="dynamic-table-search-input"
              placeholder="Search beds..."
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

          {/* Add Bed Button */}
          <button
            type="button"
            className="btn-primary-cta"
            disabled={!selectedRoom}
            style={{ 
              padding: '8px 16px', 
              fontSize: '0.875rem', 
              ...(!selectedRoom ? { opacity: 0.5, cursor: 'not-allowed' } : {}) 
            }}
            onClick={() => {
              if (!selectedRoom) { toast.error('Please select a room first'); return; }
              const room = rooms.find((r) => String(r._id) === String(selectedRoom));
              if (room && beds.filter((b) => b.isActive).length >= room.roomCapacity) {
                toast.warning(`Room capacity is ${room.roomCapacity}. Cannot add more beds.`);
                return;
              }
              setIsModalOpen(true);
            }}
          >
            <Plus size={16} />
            Add Bed
          </button>

          {/* Auto Create */}
          <button
            type="button"
            className="btn-secondary-cta"
            disabled={!selectedRoom}
            style={{ 
              padding: '8px 14px', 
              fontSize: '0.875rem', 
              ...(!selectedRoom ? { opacity: 0.5, cursor: 'not-allowed' } : {}) 
            }}
            onClick={handleAutoCreate}
          >
            <Sparkles size={14} />
            Auto Create
          </button>

          {/* Bed Config */}
          <button
            type="button"
            className="btn-secondary-cta"
            style={{ padding: '8px 14px', fontSize: '0.875rem' }}
            onClick={() => setIsConfigModalOpen(true)}
          >
            <SlidersHorizontal size={14} />
            Bed Config
          </button>
        </div>
      </div>

      <DynamicTable
        columns={columns}
        data={beds}
        keyField="_id"
        loading={loading}
        emptyMessage={!selectedRoom ? "Please select a hotel and room above to manage beds." : "No beds found for this room."}
        searchable={false}
        searchValue={search}
        searchFields={['bedNumber', 'bedType']}
      />

      {isModalOpen && (
        <BedFormModal
          isOpen={isModalOpen}
          onClose={() => { setIsModalOpen(false); setSelectedBed(null); }}
          onSubmit={selectedBed ? handleEdit : handleAdd}
          initialData={selectedBed}
          bedConfigs={bedConfigs}
        />
      )}

      {isConfigModalOpen && (
        <BedConfigModal
          isOpen={isConfigModalOpen}
          onClose={() => setIsConfigModalOpen(false)}
          configs={bedConfigs}
          onConfigUpdated={(updated) => setBedConfigs(updated)}
        />
      )}

      {autoCreateContext && (
        <AutoCreateBedsModal
          isOpen={Boolean(autoCreateContext)}
          onClose={() => {
            if (!autoCreating) setAutoCreateContext(null);
          }}
          onConfirm={handleConfirmAutoCreate}
          roomNumber={autoCreateContext.roomNumber}
          neededCount={autoCreateContext.needed}
          bedConfigs={bedConfigs}
          isSubmitting={autoCreating}
        />
      )}

      {bedToDelete && (
        <ConfirmDeleteModal
          isOpen={Boolean(bedToDelete)}
          title="Delete Bed"
          message={`Are you sure you want to delete Bed ${bedToDelete.bedNumber}? This action cannot be undone.`}
          onConfirm={() => {
            const targetId = bedToDelete._id;
            setBedToDelete(null);
            handleDelete(targetId);
          }}
          onClose={() => setBedToDelete(null)}
        />
      )}
    </div>
  );
};

export default BedManagement;
