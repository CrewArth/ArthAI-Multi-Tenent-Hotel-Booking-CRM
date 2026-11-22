import React, { useEffect, useState, useMemo } from "react";
import { toast } from "react-toastify";
import api from "../../utils/api";
import EditUserModal from "../components/EditUserModel";
import CreateUserModal from "../components/CreateUserModal";
import AssignGuestHouseModal from "../components/AssignGuestHouseModal";
import ChangePasswordModal from "../components/ChangePasswordModal";
import { getStoredUser } from "../../utils/auth";
import { 
  User, 
  Mail, 
  Shield, 
  Phone, 
  Building, 
  Activity, 
  Settings, 
  Edit2, 
  KeyRound, 
  Building2,
  Search,
  X,
  Plus
} from "lucide-react";
import DynamicTable, { StatusBadge, ActionButton, AvatarCell } from "../../components/DynamicTable";

const UsersList = () => {
  const currentUser = getStoredUser();
  const isHotelAdmin = currentUser?.role === 'HOTEL_ADMIN' || currentUser?.role === 'HOTEL-ADMIN';

  const [users, setUsers]               = useState([]);
  const [loading, setLoading]           = useState(true);
  const [err, setErr]                   = useState("");
  const [selectedUser, setSelectedUser] = useState(null);
  const [subUsage, setSubUsage]         = useState(null);

  // Modals
  const [isEditOpen, setIsEditOpen]         = useState(false);
  const [isCreateOpen, setIsCreateOpen]     = useState(false);
  const [isAssignOpen, setIsAssignOpen]     = useState(false);
  const [isPasswordOpen, setIsPasswordOpen] = useState(false);

  // Pagination & filter
  const [currentPage, setCurrentPage]   = useState(1);
  const [totalPages, setTotalPages]     = useState(1);
  const [totalUsers, setTotalUsers]     = useState(0);
  const [limit, setLimit]               = useState(10);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch]             = useState("");

  const fetchUsers = async (page = 1, pageSize = limit) => {
    try {
      setLoading(true);
      setErr("");
      const res = await api.post("/api/admin/users/list", { page, limit: pageSize });
      setUsers(res.data.users || []);
      setTotalPages(res.data.totalPages || 1);
      setTotalUsers(res.data.totalUsers || (res.data.users ? res.data.users.length : 0));
    } catch (e) {
      console.error(e);
      setErr("Failed to load users");
    } finally {
      setLoading(false);
    }
  };

  const fetchSubUsage = async () => {
    try {
      const res = await api.post("/api/subscription/usage");
      setSubUsage(res.data);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchUsers(currentPage, limit);
    fetchSubUsage();
  }, [currentPage, limit]);

  const planName = subUsage?.plan || 'BASIC';
  const maxAdmins = subUsage?.limits?.maxAdminsPerHotel ?? 1;
  const currentAdmins = subUsage?.usage?.admins?.current ?? users.filter(u => u.role === 'ADMIN').length;
  const isAdminLimitReached = currentAdmins >= maxAdmins;
  const adminHoverMessage = isAdminLimitReached
    ? `Subscription limit reached: Your ${planName} plan allows a maximum of ${maxAdmins} admin account(s). Please upgrade your plan.`
    : '';

  const filtered = useMemo(() => {
    return users.filter((u) => {
      if (u.role === "SUPER_ADMIN") return false;
      if (statusFilter === "active" && !u.isActive) return false;
      if (statusFilter === "inactive" && u.isActive) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const fullName = `${u.firstName || ''} ${u.lastName || ''}`.toLowerCase();
        const email = String(u.email || '').toLowerCase();
        const phone = String(u.phone || '').toLowerCase();
        const username = String(u.credentialUsername || '').toLowerCase();
        if (!fullName.includes(q) && !email.includes(q) && !phone.includes(q) && !username.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [users, statusFilter, search]);

  const handleUpdate = async (formData) => {
    try {
      await api.put(`/api/users/${selectedUser._id}`, formData);
      toast.success("Admin details updated successfully!");
      setIsEditOpen(false);
      fetchUsers(currentPage, limit);
      fetchSubUsage();
    } catch (error) {
      console.error("Update admin error:", error);
      const errorMessage =
        error.response?.data?.message ||
        error.response?.data?.error ||
        "Failed to update admin. Please try again.";
      toast.error(errorMessage);
      throw error;
    }
  };

  // Columns definition matching the reference image layout
  const columns = useMemo(() => [
    {
      key: 'name',
      header: 'Full Name',
      icon: <User size={13} />,
      minWidth: '200px',
      align: 'left',
      render: (u) => (
        <AvatarCell
          name={`${u.firstName || ''} ${u.lastName || ''}`.trim() || u.credentialUsername || 'Admin'}
          subtitle={u.credentialUsername ? `@${u.credentialUsername}` : null}
        />
      ),
    },
    {
      key: 'email',
      header: 'Email',
      icon: <Mail size={13} />,
      minWidth: '200px',
      align: 'left',
      render: (u) => (
        <span style={{ color: '#2563eb', fontWeight: '500' }}>
          {u.email}
        </span>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      icon: <Shield size={13} />,
      width: '130px',
      align: 'center',
      render: (u) => (
        <span
          style={{
            fontSize: '11px',
            fontWeight: '700',
            padding: '3px 8px',
            borderRadius: '6px',
            background: u.role === 'HOTEL_ADMIN' ? '#fef3c7' : '#eff6ff',
            color: u.role === 'HOTEL_ADMIN' ? '#b45309' : '#1d4ed8',
            border: u.role === 'HOTEL_ADMIN' ? '1px solid #fde68a' : '1px solid #bfdbfe'
          }}
        >
          {u.role || 'ADMIN'}
        </span>
      ),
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
      key: 'assignedGuestHouseId',
      header: 'Assigned Hotel',
      icon: <Building size={13} />,
      minWidth: '150px',
      align: 'left',
      render: (u) => {
        const hotelName = typeof u.assignedGuestHouseId === 'object' && u.assignedGuestHouseId
          ? u.assignedGuestHouseId.guestHouseName
          : u.assignedGuestHouseId || null;
        return (
          <span style={{ fontWeight: hotelName ? '600' : '400', color: hotelName ? '#0f172a' : '#94a3b8' }}>
            {hotelName || 'Unassigned'}
          </span>
        );
      },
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
      width: '250px',
      minWidth: '250px',
      render: (u) => (
        <div className="dt-actions-group" style={{ justifyContent: 'flex-end' }}>
          <ActionButton
            icon={<Edit2 size={13} />}
            label="Edit"
            variant="edit"
            onClick={() => { setSelectedUser(u); setIsEditOpen(true); }}
          />
          {!isHotelAdmin && (
            <ActionButton
              icon={<Building2 size={13} />}
              label="Assign"
              variant="assign"
              onClick={() => { setSelectedUser(u); setIsAssignOpen(true); }}
            />
          )}
          <ActionButton
            icon={<KeyRound size={13} />}
            label="Password"
            variant="toggle"
            onClick={() => { setSelectedUser(u); setIsPasswordOpen(true); }}
          />
        </div>
      ),
    },
  ], [isHotelAdmin]);

  return (
    <div className="page-root">
      {/* Header */}
      <div className="page-header-row">
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
          <h1 className="page-title">Admin Management</h1>
          {subUsage && (
            <span style={{ fontSize: '0.82rem', color: '#64748b', fontWeight: '500' }}>
              Plan: <strong style={{ color: '#1e293b' }}>{planName}</strong> ({currentAdmins}/{maxAdmins} Admins)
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
            <option value="inactive">Inactive Only</option>
          </select>

          {/* Search Box */}
          <div className="dynamic-table-search-box">
            <Search size={15} className="dynamic-table-search-icon" />
            <input
              type="text"
              className="dynamic-table-search-input"
              placeholder="Search admins by name, email..."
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

          {/* Add Admin Button */}
          <button
            type="button"
            className="btn-primary-cta"
            disabled={isAdminLimitReached}
            title={adminHoverMessage}
            style={{ 
              padding: '8px 16px', 
              fontSize: '0.875rem', 
              ...(isAdminLimitReached ? { opacity: 0.5, cursor: 'not-allowed' } : {}) 
            }}
            onClick={() => setIsCreateOpen(true)}
          >
            <Plus size={16} />
            Add Admin {isAdminLimitReached && `(${currentAdmins}/${maxAdmins})`}
          </button>
        </div>
      </div>

      {err ? (
        <div style={{ color: '#dc2626', padding: '16px 0' }}>{err}</div>
      ) : (
        <DynamicTable
          columns={columns}
          data={filtered}
          keyField="_id"
          loading={loading}
          emptyMessage="No administrators found."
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
      )}

      {isEditOpen && (
        <EditUserModal
          user={selectedUser}
          onClose={() => setIsEditOpen(false)}
          onSubmit={handleUpdate}
        />
      )}
      {isCreateOpen && (
        <CreateUserModal
          onClose={() => setIsCreateOpen(false)}
          onSuccess={() => { fetchUsers(currentPage, limit); fetchSubUsage(); setIsCreateOpen(false); }}
        />
      )}
      {isAssignOpen && selectedUser && (
        <AssignGuestHouseModal
          user={selectedUser}
          onClose={() => { setIsAssignOpen(false); setSelectedUser(null); }}
          onSuccess={() => fetchUsers(currentPage, limit)}
        />
      )}
      {isPasswordOpen && selectedUser && (
        <ChangePasswordModal
          user={selectedUser}
          onClose={() => { setIsPasswordOpen(false); setSelectedUser(null); }}
          onSuccess={() => fetchUsers(currentPage, limit)}
        />
      )}
    </div>
  );
};

export default UsersList;
