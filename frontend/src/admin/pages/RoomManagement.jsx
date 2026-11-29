import React, { useCallback, useEffect, useState, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import RoomFormModal from '../components/RoomFormModel';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import { toast } from 'react-toastify';
import api from '../../utils/api';
import { RupeeIcon } from '../../common/icons';
import { getStoredUser } from '../../utils/auth';
import { 
  DoorOpen, 
  Tag, 
  Users, 
  Percent, 
  IndianRupee, 
  Receipt, 
  Activity, 
  Settings, 
  Edit2, 
  Power, 
  Trash2,
  Search,
  X,
  Plus
} from 'lucide-react';
import DynamicTable, { StatusBadge, ActionButton } from '../../components/DynamicTable';

const RoomManagement = () => {
  const [searchParams] = useSearchParams();
  const ghFromQuery = searchParams.get('guestHouseId');

  const user = getStoredUser();
  const rawAssigned = user?.assignedGuestHouseId;
  const assignedId = typeof rawAssigned === 'object'
    ? (rawAssigned?.guestHouseId || rawAssigned?._id)
    : rawAssigned;
  const isHotelAdmin = user?.role === 'HOTEL_ADMIN' || user?.role === 'HOTEL-ADMIN';
  const isScopedAdmin = isHotelAdmin || (user?.role === 'ADMIN' && Boolean(assignedId));

  const [rooms, setRooms]               = useState([]);
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [roomToDelete, setRoomToDelete] = useState(null);
  const [isModalOpen, setIsModalOpen]   = useState(false);
  const [guestHouse, setGuestHouse]     = useState(isScopedAdmin && typeof rawAssigned === 'object' && rawAssigned ? rawAssigned : null);
  const [guestHouses, setGuestHouses]   = useState(isScopedAdmin && typeof rawAssigned === 'object' && rawAssigned ? [rawAssigned] : []);
  const [selectedGHId, setSelectedGHId] = useState(ghFromQuery || (isScopedAdmin && assignedId ? assignedId : null));
  const [loading, setLoading]           = useState(false);
  const [search, setSearch]             = useState('');
  const [subUsage, setSubUsage]         = useState(null);
  const [togglingRoomId, setTogglingRoomId] = useState(null);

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
          setSelectedGHId(targetId);
        }
      }
      setGuestHouses(list);
    } catch (err) { console.error(err); }
  };

  const fetchSubUsage = useCallback(async () => {
    try {
      const res = await api.post('/api/subscription/usage');
      setSubUsage(res.data);
    } catch (err) { console.error(err); }
  }, []);

  useEffect(() => {
    fetchGuestHouses();
    fetchSubUsage();
  }, []);

  const fetchRooms = useCallback(async (ghId) => {
    if (!ghId) { setRooms([]); setGuestHouse(null); return; }
    setLoading(true);
    try {
      const res = await api.post('/api/rooms/by-guesthouse', { guestHouseId: ghId });
      setRooms(res.data.rooms || []);
      setGuestHouse(res.data.guestHouse || null);
    } catch (err) {
      console.error(err);
      toast.error('Failed to load rooms');
      setRooms([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedGHId) {
      fetchRooms(selectedGHId);
    } else {
      setRooms([]);
      setGuestHouse(null);
    }
  }, [selectedGHId, fetchRooms]);

  const planName = subUsage?.plan || 'BASIC';
  const maxRoomsPerHotel = subUsage?.limits?.maxRoomsPerHotel ?? 10;
  const currentRoomCount = rooms.length;
  const isRoomLimitReached = currentRoomCount >= maxRoomsPerHotel;
  const roomHoverMessage = isRoomLimitReached
    ? `Subscription limit reached: Your ${planName} plan allows a maximum of ${maxRoomsPerHotel} room(s) per hotel. Please upgrade your plan.`
    : '';

  const handleAdd = async (formData) => {
    if (!selectedGHId) { toast.error('No hotel selected'); return; }
    formData.guestHouseId = selectedGHId;
    try {
      await api.post('/api/rooms', formData);
      toast.success('Room added');
      setIsModalOpen(false);
      fetchRooms(selectedGHId);
      fetchSubUsage();
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.response?.data?.error || 'Failed to add room');
    }
  };

  const handleEdit = async (formData) => {
    const targetId = selectedRoom?._id;
    if (!targetId) return;
    try {
      const res = await api.put(`/api/rooms/${targetId}`, formData);
      const updatedRoom = res.data?.room;
      setRooms((prevRooms) =>
        prevRooms.map((r) =>
          r._id === targetId
            ? updatedRoom
              ? { ...r, ...updatedRoom }
              : {
                  ...r,
                  ...formData,
                  roomNumber: Number(formData.roomNumber),
                  roomCapacity: Number(formData.roomCapacity),
                  price: formData.price !== '' ? Number(formData.price) : r.price,
                  discountPercentage: formData.discountPercentage !== '' ? Number(formData.discountPercentage) : 0,
                }
            : r
        )
      );
      toast.success('Room updated');
      setIsModalOpen(false);
      setSelectedRoom(null);
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.response?.data?.error || 'Failed to update room');
    }
  };

  const toggleAvailability = useCallback(async (roomId, current) => {
    const nextAvailability = !current;

    setRooms((prevRooms) =>
      prevRooms.map((r) =>
        r._id === roomId ? { ...r, isAvailable: nextAvailability } : r
      )
    );
    setTogglingRoomId(roomId);

    try {
      await api.patch(`/api/rooms/${roomId}/availability`, { isAvailable: nextAvailability });
      toast.success(`Room marked as ${nextAvailability ? 'Available' : 'Maintenance'}`);
    } catch (err) {
      console.error('toggleAvailability error:', err);
      setRooms((prevRooms) =>
        prevRooms.map((r) =>
          r._id === roomId ? { ...r, isAvailable: current } : r
        )
      );
      toast.error(err?.response?.data?.message || 'Failed to update room availability');
    } finally {
      setTogglingRoomId(null);
    }
  }, []);

  const deleteRoom = useCallback(async (roomId) => {
    try {
      await api.delete(`/api/rooms/${roomId}`);
      toast.success('Room deleted');
      if (selectedGHId) {
        fetchRooms(selectedGHId);
      } else {
        setRooms((prev) => prev.filter((r) => r._id !== roomId));
      }
      fetchSubUsage();
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.response?.data?.error || 'Failed to delete room');
    }
  }, [selectedGHId, fetchRooms, fetchSubUsage]);

  const columns = useMemo(() => [
    {
      key: 'roomNumber',
      header: 'Room No.',
      icon: <DoorOpen size={13} />,
      width: '130px',
      align: 'left',
      render: (r) => (
        <span style={{ fontWeight: '700', color: '#0f172a' }}>
          Room {r.roomNumber}
        </span>
      ),
    },
    {
      key: 'roomType',
      header: 'Room Type',
      icon: <Tag size={13} />,
      minWidth: '150px',
      align: 'left',
      render: (r) => (
        <span style={{ textTransform: 'capitalize', fontWeight: '500' }}>
          {r.roomType || 'Standard'}
        </span>
      ),
    },
    {
      key: 'roomCapacity',
      header: 'Capacity',
      icon: <Users size={13} />,
      align: 'center',
      width: '110px',
      render: (r) => (
        <span style={{ fontWeight: '600', color: '#475569' }}>
          {r.roomCapacity} guests
        </span>
      ),
    },
    {
      key: 'price',
      header: 'Price (night)',
      icon: <IndianRupee size={13} />,
      width: '130px',
      align: 'right',
      render: (r) => (
        <span style={{ color: '#475569', fontWeight: '500' }}>
          {r.price ? `${RupeeIcon}${r.price.toLocaleString('en-IN')}` : '—'}
        </span>
      ),
    },
    {
      key: 'discountPercentage',
      header: 'Discount',
      icon: <Percent size={13} />,
      width: '110px',
      align: 'center',
      render: (r) => (
        <span style={{ color: r.discountPercentage ? '#059669' : '#94a3b8', fontWeight: r.discountPercentage ? '600' : '400' }}>
          {r.discountPercentage ? `${r.discountPercentage}%` : '—'}
        </span>
      ),
    },
    {
      key: 'finalPrice',
      header: 'Final Price',
      icon: <Receipt size={13} />,
      width: '130px',
      align: 'right',
      render: (r) => {
        const price = r.price ?? 0;
        const discount = r.discountPercentage ?? 0;
        const finalPrice = price - (price * discount) / 100;
        return (
          <span style={{ fontWeight: '700', color: '#0f172a' }}>
            {price ? `${RupeeIcon}${finalPrice.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
          </span>
        );
      },
    },
    {
      key: 'isAvailable',
      header: 'Availability',
      icon: <Activity size={13} />,
      width: '140px',
      align: 'center',
      render: (r) => (
        <StatusBadge 
          status={r.isAvailable ? 'available' : 'maintenance'} 
          label={r.isAvailable ? 'Available' : 'Maintenance'} 
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      icon: <Settings size={13} />,
      align: 'right',
      width: '270px',
      minWidth: '270px',
      render: (r) => (
        <div className="dt-actions-group" style={{ justifyContent: 'flex-end' }}>
          <ActionButton
            icon={<Edit2 size={13} />}
            label="Edit"
            variant="edit"
            onClick={() => { setSelectedRoom(r); setIsModalOpen(true); }}
          />
          <ActionButton
            icon={<Power size={13} />}
            label={r.isAvailable ? 'Maintenance' : 'Activate'}
            variant="toggle"
            disabled={togglingRoomId === r._id}
            onClick={() => toggleAvailability(r._id, r.isAvailable)}
          />
          <ActionButton
            icon={<Trash2 size={13} />}
            label="Delete"
            variant="delete"
            onClick={() => setRoomToDelete(r)}
          />
        </div>
      ),
    },
  ], [togglingRoomId, toggleAvailability]);

  return (
    <div className="page-root">
      {/* Header */}
      <div className="page-header-row">
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
          <h1 className="page-title">Room Management</h1>
          {selectedGHId && subUsage && (
            <span style={{ fontSize: '0.82rem', color: '#64748b', fontWeight: '500' }}>
              Plan: <strong style={{ color: '#1e293b' }}>{planName}</strong> ({currentRoomCount}/{maxRoomsPerHotel} Rooms)
            </span>
          )}
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          {/* Hotel Filter */}
          <select
            className="dynamic-table-filter-select"
            value={selectedGHId || ''}
            disabled={isHotelAdmin || (isScopedAdmin && Boolean(selectedGHId))}
            style={isHotelAdmin || (isScopedAdmin && Boolean(selectedGHId)) ? { opacity: 0.85, cursor: 'not-allowed' } : {}}
            onChange={(e) => setSelectedGHId(e.target.value || null)}
          >
            {!selectedGHId && <option value="">Select Hotel</option>}
            {guestHouses.map((g) => (
              <option key={g.guestHouseId || g._id} value={g.guestHouseId || g._id}>
                {g.guestHouseName}
              </option>
            ))}
          </select>

          {/* Search Box */}
          <div className="dynamic-table-search-box">
            <Search size={15} className="dynamic-table-search-icon" />
            <input
              type="text"
              className="dynamic-table-search-input"
              placeholder="Search rooms by number, type..."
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

          {/* Add Room Button */}
          <button
            type="button"
            className="btn-primary-cta"
            disabled={!selectedGHId || isRoomLimitReached}
            title={roomHoverMessage}
            style={{ 
              padding: '8px 16px', 
              fontSize: '0.875rem', 
              ...((!selectedGHId || isRoomLimitReached) ? { opacity: 0.5, cursor: 'not-allowed' } : {}) 
            }}
            onClick={() => {
              if (!selectedGHId) { alert('Please select a Hotel first.'); return; }
              setIsModalOpen(true);
            }}
          >
            <Plus size={16} />
            Add Room {isRoomLimitReached && `(${currentRoomCount}/${maxRoomsPerHotel})`}
          </button>
        </div>
      </div>

      <DynamicTable
        columns={columns}
        data={rooms}
        keyField="_id"
        loading={loading}
        emptyMessage={selectedGHId ? "No rooms found for this hotel." : "Please select a hotel above to view rooms."}
        searchable={false}
        searchValue={search}
        searchFields={['roomNumber', 'roomType']}
      />

      {isModalOpen && (
        <RoomFormModal
          isOpen={isModalOpen}
          onClose={() => { setIsModalOpen(false); setSelectedRoom(null); }}
          onSubmit={selectedRoom ? handleEdit : handleAdd}
          initialData={selectedRoom}
        />
      )}

      {roomToDelete && (
        <ConfirmDeleteModal
          isOpen={Boolean(roomToDelete)}
          title="Delete Room"
          message={`Are you sure you want to delete Room ${roomToDelete.roomNumber}? This action cannot be undone.`}
          onConfirm={() => {
            const targetId = roomToDelete._id;
            setRoomToDelete(null);
            deleteRoom(targetId);
          }}
          onClose={() => setRoomToDelete(null)}
        />
      )}
    </div>
  );
};

export default RoomManagement;
