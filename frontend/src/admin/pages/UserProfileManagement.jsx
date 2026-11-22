import React, { useEffect, useState, useMemo } from 'react';
import { toast } from 'react-toastify';
import api from '../../utils/api';
import { 
  User as UserIcon, 
  Calendar, 
  Mail, 
  Phone, 
  MapPin, 
  Shield, 
  Hash,
  Activity,
  Settings,
  Eye, 
  BookOpen, 
  X,
  Search,
  Building,
  CheckCircle,
  XCircle
} from 'lucide-react';
import DynamicTable, { StatusBadge, ActionButton } from '../../components/DynamicTable';

const UserProfileManagement = () => {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [selectedUser, setSelectedUser] = useState(null);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);
  const [limit, setLimit] = useState(10);

  // Bookings modal state
  const [isBookingsModalOpen, setIsBookingsModalOpen] = useState(false);
  const [bookingsModalUser, setBookingsModalUser] = useState(null);
  const [userBookings, setUserBookings] = useState([]);
  const [loadingBookings, setLoadingBookings] = useState(false);

  const handleOpenProfile = (user) => {
    setSelectedUser(user);
    setIsProfileModalOpen(true);
  };

  const fetchUsers = async (page = 1, search = searchInput, pageSize = limit) => {
    try {
      setLoading(true);
      setErr('');
      const res = await api.post('/api/admin/users/regular-users', {
        page,
        limit: pageSize,
        search,
      });
      setUsers(res.data.users || []);
      setTotalPages(res.data.totalPages || 1);
      setTotalUsers(res.data.totalUsers || 0);
      setCurrentPage(res.data.currentPage || 1);
    } catch (e) {
      console.error(e);
      setErr('Failed to load users');
      toast.error('Failed to load users');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers(currentPage, searchInput, limit);
  }, [currentPage, limit]);

  const handleSearchChange = (val) => {
    setSearchInput(val);
    setCurrentPage(1);
    fetchUsers(1, val, limit);
  };

  const formatBookingId = (b) => {
    if (!b) return '—';
    if (b.bookingId) return b.bookingId;
    const rawId = String(b._id || b.id || '');
    if (!rawId) return '—';
    return `BK-${rawId.slice(-8).toUpperCase()}`;
  };

  const handleShowBookings = async (user) => {
    setBookingsModalUser(user);
    setIsBookingsModalOpen(true);
    setLoadingBookings(true);
    try {
      const res = await api.post(`/api/bookings/user-history/${user._id}`);
      setUserBookings(res.data.bookings || []);
    } catch (error) {
      console.error('Error fetching bookings history:', error);
      toast.error('Failed to load user booking history');
      setUserBookings([]);
    } finally {
      setLoadingBookings(false);
    }
  };

  const columns = useMemo(() => [
    {
      key: 'name',
      header: 'Full Name',
      icon: <UserIcon size={13} />,
      minWidth: '180px',
      align: 'left',
      render: (u) => (
        <div>
          <div style={{ fontWeight: '600', color: '#0f172a' }}>
            {`${u.firstName || ''} ${u.lastName || ''}`.trim() || 'Guest'}
          </div>
          {u.nationality && (
            <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '1px' }}>
              {u.nationality}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'email',
      header: 'Email',
      icon: <Mail size={13} />,
      minWidth: '180px',
      align: 'left',
      render: (u) => <span style={{ color: '#2563eb', fontWeight: '500' }}>{u.email || '—'}</span>,
    },
    {
      key: 'phone',
      header: 'Phone',
      icon: <Phone size={13} />,
      width: '130px',
      align: 'left',
      render: (u) => <span style={{ color: '#475569' }}>{u.phone || '—'}</span>,
    },
    {
      key: 'identityType',
      header: 'Identity Type',
      icon: <Shield size={13} />,
      width: '130px',
      align: 'left',
      render: (u) => <span style={{ textTransform: 'capitalize' }}>{u.identityType || '—'}</span>,
    },
    {
      key: 'identityNumber',
      header: 'Identity No',
      icon: <Hash size={13} />,
      width: '130px',
      align: 'left',
      render: (u) => <code>{u.identityNumber || '—'}</code>,
    },
    {
      key: 'status',
      header: 'Status',
      icon: <Activity size={13} />,
      width: '120px',
      align: 'center',
      render: (u) => (
        <StatusBadge 
          status={u.isActive ? 'active' : 'inactive'} 
          label={u.isActive ? 'Active' : 'Inactive'} 
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      icon: <Settings size={13} />,
      align: 'right',
      width: '200px',
      minWidth: '200px',
      render: (u) => (
        <div className="dt-actions-group" style={{ justifyContent: 'flex-end' }}>
          <ActionButton
            icon={<Eye size={13} />}
            label="Profile"
            variant="edit"
            onClick={() => handleOpenProfile(u)}
          />
          <ActionButton
            icon={<BookOpen size={13} />}
            label="Bookings"
            variant="assign"
            onClick={() => handleShowBookings(u)}
          />
        </div>
      ),
    },
  ], []);

  return (
    <div className="page-root">
      <div className="page-header-row">
        <div>
          <h1 className="page-title">Guest Directory</h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <div className="dynamic-table-search-box">
            <Search size={15} className="dynamic-table-search-icon" />
            <input
              type="text"
              className="dynamic-table-search-input"
              placeholder="Search guests by name, email, phone..."
              value={searchInput}
              onChange={(e) => handleSearchChange(e.target.value)}
            />
            {searchInput && (
              <button
                type="button"
                className="dynamic-table-search-clear"
                onClick={() => handleSearchChange('')}
                title="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      </div>

      <DynamicTable
        columns={columns}
        data={users}
        keyField="_id"
        loading={loading}
        emptyMessage={searchInput ? `No guests found matching "${searchInput}"` : "No guest records found."}
        searchable={false}
        serverPagination={{
          page: currentPage,
          totalPages,
          totalRows: totalUsers,
          limit,
          onPageChange: (newPage) => setCurrentPage(newPage),
          onLimitChange: (newLimit) => {
            setLimit(newLimit);
            setCurrentPage(1);
          },
        }}
      />

      {/* User Profile Modal Popup */}
      {isProfileModalOpen && selectedUser && (
        <div className="page-modal-backdrop" onClick={() => setIsProfileModalOpen(false)}>
          <div
            className="page-modal-card"
            style={{ maxWidth: '850px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="page-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '50%',
                    background: '#eff6ff',
                    color: '#2563eb',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                  }}
                >
                  {selectedUser.firstName ? selectedUser.firstName.charAt(0).toUpperCase() : 'U'}
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.25rem', color: '#0f172a' }}>
                    {selectedUser.firstName || ''} {selectedUser.lastName || ''}
                  </h3>
                  <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
                    {selectedUser.email || 'No email provided'}
                  </span>
                </div>
              </div>
              <button className="page-modal-close" onClick={() => setIsProfileModalOpen(false)}>
                ✕
              </button>
            </div>

            <div className="page-modal-body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
                <div style={{ background: '#f8fafc', padding: '14px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#64748b', fontSize: '0.8rem', fontWeight: 600 }}>
                    <Phone size={14} /> Contact Phone
                  </div>
                  <div style={{ marginTop: '4px', fontSize: '0.95rem', fontWeight: 600, color: '#1e293b' }}>
                    {selectedUser.phone || '—'}
                  </div>
                </div>

                <div style={{ background: '#f8fafc', padding: '14px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#64748b', fontSize: '0.8rem', fontWeight: 600 }}>
                    <Shield size={14} /> Identification
                  </div>
                  <div style={{ marginTop: '4px', fontSize: '0.95rem', fontWeight: 600, color: '#1e293b' }}>
                    {selectedUser.identityType ? `${selectedUser.identityType}: ` : ''}
                    {selectedUser.identityNumber || 'Not provided'}
                  </div>
                </div>

                <div style={{ background: '#f8fafc', padding: '14px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#64748b', fontSize: '0.8rem', fontWeight: 600 }}>
                    <Calendar size={14} /> Date of Birth & Gender
                  </div>
                  <div style={{ marginTop: '4px', fontSize: '0.95rem', fontWeight: 600, color: '#1e293b' }}>
                    {selectedUser.dateOfBirth ? new Date(selectedUser.dateOfBirth).toLocaleDateString() : '—'} 
                    {selectedUser.gender ? ` (${selectedUser.gender})` : ''}
                  </div>
                </div>

                <div style={{ background: '#f8fafc', padding: '14px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#64748b', fontSize: '0.8rem', fontWeight: 600 }}>
                    <MapPin size={14} /> Residential Address
                  </div>
                  <div style={{ marginTop: '4px', fontSize: '0.95rem', fontWeight: 600, color: '#1e293b' }}>
                    {selectedUser.address || '—'}
                  </div>
                </div>
              </div>
            </div>

            <div className="page-modal-footer">
              <button
                type="button"
                className="btn-primary-cta"
                onClick={() => {
                  setIsProfileModalOpen(false);
                  handleShowBookings(selectedUser);
                }}
              >
                View Bookings History
              </button>
              <button type="button" className="btn-secondary-cta" onClick={() => setIsProfileModalOpen(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bookings Modal */}
      {isBookingsModalOpen && (
        <div className="page-modal-backdrop" onClick={() => setIsBookingsModalOpen(false)}>
          <div
            className="page-modal-card"
            style={{ maxWidth: '850px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="page-modal-header">
              <h3>Bookings for {bookingsModalUser?.firstName} {bookingsModalUser?.lastName}</h3>
              <button className="page-modal-close" onClick={() => setIsBookingsModalOpen(false)}>✕</button>
            </div>
            <div className="page-modal-body" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
              {loadingBookings ? (
                <p>Loading bookings...</p>
              ) : userBookings.length === 0 ? (
                <p>No bookings found for this guest.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {userBookings.map((b) => (
                    <div key={b._id} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontWeight: 700, color: '#0f172a' }}>
                          {b.guestHouseId?.guestHouseName ? `${b.guestHouseId.guestHouseName} — ` : ''}
                          {Array.isArray(b.roomIds) && b.roomIds.length
                            ? b.roomIds.map(r => r.roomNumber ? `Room ${r.roomNumber}` : '').filter(Boolean).join(', ')
                            : formatBookingId(b)}
                        </div>
                        <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '2px' }}>
                          ID: <span style={{ fontWeight: 600, color: '#0f172a' }}>{formatBookingId(b)}</span> | Check-in: {new Date(b.checkIn).toLocaleDateString()} | Check-out: {new Date(b.checkOut).toLocaleDateString()}
                        </div>
                      </div>
                      <StatusBadge status={b.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="page-modal-footer">
              <button type="button" className="btn-secondary-cta" onClick={() => setIsBookingsModalOpen(false)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default UserProfileManagement;
