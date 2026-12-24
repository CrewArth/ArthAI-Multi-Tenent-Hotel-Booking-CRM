import React, { useEffect, useState, useCallback, useMemo } from "react";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { FaFileExcel } from "react-icons/fa";
import { toast } from "react-toastify";
import api from "../../utils/api";
import { getCurrentMonthDateRange } from "../utils/dateUtils";
import CaptureSessionModal from "../components/CaptureSessionModal";
import { getRoleBasePath, getStoredUser, normalizeRole } from "../../utils/auth";
import { 
  Building2, 
  User, 
  Calendar, 
  DoorOpen, 
  BedSingle, 
  Activity, 
  Settings, 
  Edit2, 
  Check, 
  X as XIcon, 
  QrCode, 
  Eye,
  Hash,
  PackagePlus
} from "lucide-react";
import DynamicTable, { StatusBadge, ActionButton, AvatarCell } from "../../components/DynamicTable";

const formatDate = (dateStr) => {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-IN");
};

const LIMIT = 10;

const Bookings = () => {
  const navigate = useNavigate();
  const reduxUser = useSelector((state) => state.auth?.user);
  const currentUser = reduxUser || getStoredUser();
  const normalizedRole = normalizeRole(currentUser?.role);
  const isSuperAdmin = normalizedRole === "SUPER_ADMIN";

  const { startDate: defaultStart, endDate: defaultEnd } = getCurrentMonthDateRange();
  const [bookings, setBookings]               = useState([]);
  const [loading, setLoading]                 = useState(true);
  const [refreshing, setRefreshing]           = useState(false);
  const [error, setError]                     = useState("");
  const [selected, setSelected]               = useState(null);
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [captureBookingId, setCaptureBookingId] = useState(null);
  const [exportDate, setExportDate]           = useState(() => new Date().toISOString().slice(0, 10));
  const [isExporting, setIsExporting]         = useState(false);

  // Filter state (pending until Apply)
  const [statusInput, setStatusInput]       = useState("all");
  const [startDateInput, setStartDateInput] = useState(defaultStart);
  const [endDateInput, setEndDateInput]     = useState(defaultEnd);

  // Applied filters + pagination
  const [appliedFilters, setAppliedFilters] = useState({ status: "all", startDate: defaultStart, endDate: defaultEnd });
  const [currentPage, setCurrentPage]       = useState(1);
  const [totalPages, setTotalPages]         = useState(1);
  const [totalCount, setTotalCount]         = useState(0);

  const fetchBookings = useCallback(async (page = 1, filters = appliedFilters, silent = false) => {
    try {
      silent ? setRefreshing(true) : setLoading(true);
      setError("");

      const params = {
        page,
        limit: LIMIT,
        ...(filters.status !== "all"  && { status:    filters.status }),
        ...(filters.startDate         && { startDate:  filters.startDate }),
        ...(filters.endDate           && { endDate:    filters.endDate }),
      };

      const res = await api.post("/api/bookings/list", params);
      setBookings(Array.isArray(res.data.bookings) ? res.data.bookings : []);
      setTotalPages(res.data.totalPages  || 1);
      setCurrentPage(res.data.currentPage || page);
      setTotalCount(res.data.totalCount  || 0);
    } catch (err) {
      setError("Failed to load bookings");
      setBookings([]);
      toast.error("Failed to load bookings");
    } finally {
      silent ? setRefreshing(false) : setLoading(false);
    }
  }, [appliedFilters]);

  // Refetch when page or applied filters change
  useEffect(() => {
    fetchBookings(currentPage, appliedFilters);
  }, [currentPage, appliedFilters]);

  // Auto-refresh every 12 s when no modal/action is open
  useEffect(() => {
    const id = setInterval(() => {
      if (!selected && !actionLoadingId) fetchBookings(currentPage, appliedFilters, true);
    }, 12000);
    return () => clearInterval(id);
  }, [selected, actionLoadingId, currentPage, appliedFilters]);

  const applyFilter = () => {
    const next = { status: statusInput, startDate: startDateInput, endDate: endDateInput };
    setCurrentPage(1);
    setAppliedFilters(next);
  };

  const resetFilter = () => {
    const { startDate: defaultStart, endDate: defaultEnd } = getCurrentMonthDateRange();
    setStatusInput("all");
    setStartDateInput(defaultStart);
    setEndDateInput(defaultEnd);
    setCurrentPage(1);
    setAppliedFilters({ status: "all", startDate: defaultStart, endDate: defaultEnd });
  };

  const handleExport = async (exportAll = false) => {
    try {
      setIsExporting(true);
      const payload = {};
      if (!exportAll && exportDate) {
        payload.date = exportDate;
      } else {
        if (appliedFilters.startDate) payload.startDate = appliedFilters.startDate;
        if (appliedFilters.endDate) payload.endDate = appliedFilters.endDate;
        if (appliedFilters.status && appliedFilters.status !== "all") payload.status = appliedFilters.status;
      }

      const res = await api.post("/api/bookings/export", payload, { responseType: "blob" });
      const url  = window.URL.createObjectURL(new Blob([res.data], { type: "text/csv;charset=utf-8;" }));
      const link = document.createElement("a");
      link.href  = url;
      const downloadName = !exportAll && exportDate ? `bookings-${exportDate}.csv` : `bookings-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
      link.setAttribute("download", downloadName);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success("CSV exported successfully");
    } catch { 
      toast.error("Export failed"); 
    } finally { 
      setIsExporting(false); 
    }
  };

  const handleAction = async (id, action, currentStatus) => {
    if (currentStatus !== "pending") return toast.info("Already processed.");
    if (!window.confirm(`${action === "approve" ? "Approve" : "Reject"} this booking?`)) return;
    try {
      setActionLoadingId(id);
      await api.patch(`/api/bookings/${id}/${action}`);
      toast.success(`Booking ${action === "approve" ? "approved" : "rejected"}`);
      fetchBookings(currentPage, appliedFilters);
    } catch { toast.error("Action failed"); }
    finally  { setActionLoadingId(null); }
  };

  const columns = useMemo(() => {
    const cols = [
      {
        key: 'index',
        header: '#',
        icon: <Hash size={13} />,
        width: '50px',
        align: 'center',
        render: (_b, idx) => (
          <span style={{ fontWeight: '600', color: '#64748b' }}>
            {(currentPage - 1) * LIMIT + idx + 1}
          </span>
        ),
      },
    ];

    if (isSuperAdmin) {
      cols.push({
        key: 'guestHouseId',
        header: 'Hotel',
        icon: <Building2 size={13} />,
        width: '160px',
        render: (b) => (
          <span style={{ fontWeight: '600', color: '#0f172a' }}>
            {b.guestHouseId?.guestHouseName || '—'}
          </span>
        ),
      });
    }

    cols.push(
      {
        key: 'userId',
        header: 'Guest',
        icon: <User size={13} />,
        render: (b) => (
          <AvatarCell
            name={`${b.userId?.firstName || ''} ${b.userId?.lastName || ''}`.trim() || 'Guest'}
            subtitle={b.userId?.email || null}
          />
        ),
      },
      {
        key: 'checkIn',
        header: 'Check In',
        icon: <Calendar size={13} />,
        width: '120px',
        align: 'center',
        render: (b) => <span style={{ color: '#334155' }}>{formatDate(b.checkIn)}</span>,
      },
      {
        key: 'checkOut',
        header: 'Check Out',
        icon: <Calendar size={13} />,
        width: '120px',
        align: 'center',
        render: (b) => <span style={{ color: '#334155' }}>{formatDate(b.checkOut)}</span>,
      },
      {
        key: 'roomIds',
        header: 'Room',
        icon: <DoorOpen size={13} />,
        width: '120px',
        align: 'center',
        render: (b) => (
          <span style={{ fontWeight: '500' }}>
            {Array.isArray(b.roomIds) && b.roomIds.length 
              ? b.roomIds.map(r => r?.roomNumber ? `Room ${r.roomNumber}` : '').filter(Boolean).join(', ') || '—' 
              : '—'}
          </span>
        ),
      },
      {
        key: 'bedId',
        header: 'Bed',
        icon: <BedSingle size={13} />,
        width: '100px',
        align: 'center',
        render: (b) => (
          <span>{b.bedId?.bedNumber ? `Bed ${b.bedId.bedNumber}` : '—'}</span>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        icon: <Activity size={13} />,
        width: '130px',
        align: 'center',
        render: (b) => <StatusBadge status={b.status} />,
      },
      {
        key: 'actions',
        header: 'Actions',
        icon: <Settings size={13} />,
        align: 'right',
        width: '320px',
        minWidth: '320px',
        render: (b) => {
          const isEditDisabled = Boolean(b.isCheckedOut || b.status === "cancelled");
          return (
            <div className="dt-actions-group" style={{ justifyContent: 'flex-end' }}>
              {b.status === "pending" && (
                <>
                  <ActionButton
                    icon={<Check size={13} />}
                    label="Approve"
                    variant="approve"
                    disabled={actionLoadingId === b._id}
                    onClick={() => handleAction(b._id, "approve", b.status)}
                  />
                  <ActionButton
                    icon={<XIcon size={13} />}
                    label="Reject"
                    variant="reject"
                    disabled={actionLoadingId === b._id}
                    onClick={() => handleAction(b._id, "reject", b.status)}
                  />
                </>
              )}
              <ActionButton
                icon={<Edit2 size={13} />}
                label="Edit"
                variant="edit"
                disabled={isEditDisabled}
                onClick={() => {
                  if (isEditDisabled) return;
                  navigate(`${getRoleBasePath(normalizedRole)}/book-room`, { state: { bookingId: b._id } });
                }}
                title={b.isCheckedOut ? "Cannot edit a checked-out booking" : b.status === "cancelled" ? "Cannot edit a cancelled booking" : "Edit booking"}
              />
              <ActionButton
                icon={<PackagePlus size={13} />}
                label="Supplies"
                variant="toggle"
                disabled={isEditDisabled}
                onClick={() => {
                  if (isEditDisabled) return;
                  navigate(`/admin/bookings/${b._id}/supplies`);
                }}
                title={b.isCheckedOut ? "Cannot add supplies to a checked-out booking" : b.status === "cancelled" ? "Cannot add supplies to a cancelled booking" : "Add / view room supplies"}
              />
              <ActionButton
                icon={<QrCode size={13} />}
                label="QR"
                variant="toggle"
                onClick={() => setCaptureBookingId(b._id)}
                title="Capture verification documents via phone QR"
              />
              <ActionButton
                icon={<Eye size={13} />}
                label="View"
                onClick={() => setSelected(b)}
              />
            </div>
          );
        },
      }
    );

    return cols;
  }, [isSuperAdmin, currentPage, actionLoadingId, normalizedRole, navigate]);

  return (
    <div className="page-root bookings-root">
      {/* ── Header ── */}
      <div className="page-header-row" style={{ marginBottom: "1rem" }}>
        <div>
          <h1 className="page-title">Bookings Management</h1>
        </div>
      </div>

      {/* ── Filters & Controls (Above Table) ── */}
      <div 
        style={{ 
          display: "flex", 
          alignItems: "center", 
          justifyContent: "space-between",
          gap: 12, 
          flexWrap: "wrap", 
          margin: "0 0 14px 0",
          background: "#ffffff",
          padding: "12px 16px",
          borderRadius: "10px",
          border: "1px solid #e2e8f0"
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <select 
            className="dynamic-table-filter-select" 
            value={statusInput} 
            onChange={(e) => setStatusInput(e.target.value)}
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
          </select>

          <span style={{ fontSize: "0.8rem", fontWeight: 600, color: "#64748b" }}>From:</span>
          <input
            type="date"
            className="dynamic-table-filter-select"
            style={{ padding: "5px 8px" }}
            value={startDateInput}
            onChange={(e) => setStartDateInput(e.target.value)}
          />

          <span style={{ fontSize: "0.8rem", fontWeight: 600, color: "#64748b" }}>To:</span>
          <input
            type="date"
            className="dynamic-table-filter-select"
            style={{ padding: "5px 8px" }}
            value={endDateInput}
            min={startDateInput}
            onChange={(e) => setEndDateInput(e.target.value)}
          />

          <button 
            type="button" 
            className="btn-primary-cta" 
            style={{ padding: "6px 14px", fontSize: "0.8rem" }} 
            onClick={applyFilter}
          >
            Apply
          </button>
          <button 
            type="button" 
            className="btn-secondary-cta" 
            style={{ padding: "6px 14px", fontSize: "0.8rem" }} 
            onClick={resetFilter}
          >
            Reset
          </button>

          {refreshing && (
            <span style={{ fontSize: "0.78rem", color: "#94a3b8", marginLeft: 4 }}>
              Refreshing…
            </span>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <input
            type="date"
            className="dynamic-table-filter-select"
            value={exportDate}
            title="Optional date for single-day export"
            placeholder="Select date (optional)"
            onChange={(e) => setExportDate(e.target.value)}
          />
          <button
            type="button"
            className="btn-primary-cta"
            onClick={() => handleExport(false)}
            disabled={isExporting}
            style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 14px", fontSize: "0.825rem", background: "#16a34a" }}
            title="Export CSV for selected date or active filters"
          >
            <FaFileExcel />
            {isExporting ? "Exporting…" : exportDate ? "Export Day CSV" : "Export CSV"}
          </button>
          {exportDate && (
            <button
              type="button"
              className="btn-secondary-cta"
              onClick={() => handleExport(true)}
              disabled={isExporting}
              style={{ padding: "7px 12px", fontSize: "0.8rem" }}
              title="Export all transactions regardless of selected date"
            >
              Export All CSV
            </button>
          )}
        </div>
      </div>

      {error ? (
        <div style={{ color: "#dc2626", padding: "16px 0" }}>{error}</div>
      ) : (
        <DynamicTable
          fullHeight={true}
          columns={columns}
          data={bookings}
          keyField="_id"
          loading={loading}
          emptyMessage="No bookings found matching your selected filters."
          searchable={false}
          serverPagination={{
            page: currentPage,
            totalPages,
            totalRows: totalCount,
            limit: LIMIT,
            onPageChange: (newPage) => setCurrentPage(newPage),
          }}
        />
      )}

      {/* ── Detail Modal ── */}
      {selected && (
        <div className="modal-backdrop" onClick={() => setSelected(null)}>
          <div className="modal-container" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <h2 style={{ marginBottom: 16 }}>Booking Details</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: "0.875rem" }}>
              {isSuperAdmin && (
                <div><strong>Hotel:</strong> {selected.guestHouseId?.guestHouseName || "—"}</div>
              )}
              <div>
                <strong>Guest:</strong> {selected.userId?.firstName} {selected.userId?.lastName}
                {selected.userId?.email && <span style={{ color: "#64748b" }}> ({selected.userId.email})</span>}
                {selected.userId?.phone && <span style={{ color: "#64748b" }}> · {selected.userId.phone}</span>}
              </div>
              <div><strong>Check In:</strong>  {formatDate(selected.checkIn)}</div>
              <div><strong>Check Out:</strong> {formatDate(selected.checkOut)}</div>
              <div><strong>Room:</strong>      {Array.isArray(selected.roomIds) && selected.roomIds.length ? selected.roomIds.map(r => r?.roomNumber ? `Room ${r.roomNumber}` : '').filter(Boolean).join(', ') || '—' : '—'}</div>
              <div><strong>Bed:</strong>       {selected.bedId?.bedNumber ? `Bed ${selected.bedId.bedNumber}` : "—"}</div>
              <div>
                <strong>Status:</strong>{" "}
                <StatusBadge status={selected.status} />
              </div>
              <div>
                <strong>Checked Out:</strong>{" "}
                {selected.isCheckedOut ? <span style={{ color: "#16a34a" }}>Yes</span> : <span style={{ color: "#64748b" }}>No</span>}
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 20 }}>
              <button className="btn-action view" onClick={() => setSelected(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile QR document verification capture modal */}
      {captureBookingId && (
        <CaptureSessionModal
          bookingId={captureBookingId}
          onClose={() => setCaptureBookingId(null)}
          onSuccess={() => {
            setCaptureBookingId(null);
            fetchBookings(currentPage, appliedFilters, true);
          }}
        />
      )}
    </div>
  );
};

export default Bookings;
