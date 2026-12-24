import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { ArrowLeft, ChevronDown, Loader2, PackagePlus, Search } from 'lucide-react';
import api from '../../utils/api';
import './bookingItems.css';

const LIMIT = 10;

const currency = (value) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value || 0));

const formatDateTime = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export default function BookingItemsPage() {
  const { bookingId } = useParams();
  const navigate = useNavigate();

  const [booking, setBooking] = useState(null);
  const [availableItems, setAvailableItems] = useState([]);
  const [issues, setIssues] = useState([]);
  const [unbilledTotal, setUnbilledTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [selectedItemId, setSelectedItemId] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [itemSearch, setItemSearch] = useState('');
  const dropdownRef = useRef(null);
  const searchInputRef = useRef(null);
  const [quantity, setQuantity] = useState('1');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadAvailable = useCallback(async () => {
    const res = await api.post('/api/inventory/booking/available-items', { bookingId });
    setBooking(res.data?.booking || null);
    setAvailableItems(res.data?.items || []);
  }, [bookingId]);

  const loadIssues = useCallback(async (targetPage = 1) => {
    const res = await api.post('/api/inventory/booking/items/list', {
      bookingId,
      page: targetPage,
      limit: LIMIT,
    });
    setIssues(res.data?.issues || []);
    setUnbilledTotal(Number(res.data?.unbilledTotal || 0));
    setPage(res.data?.currentPage || targetPage);
    setTotalPages(res.data?.totalPages || 1);
    setTotalCount(res.data?.totalCount || 0);
  }, [bookingId]);

  useEffect(() => {
    if (!bookingId) return;
    let active = true;
    (async () => {
      try {
        setLoading(true);
        await Promise.all([loadAvailable(), loadIssues(1)]);
      } catch (err) {
        if (active) toast.error(err.response?.data?.message || 'Failed to load room supplies');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [bookingId, loadAvailable, loadIssues]);

  const selectedItem = useMemo(
    () => availableItems.find((item) => String(item.itemId) === String(selectedItemId)) || null,
    [availableItems, selectedItemId]
  );

  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    if (!q) return availableItems;
    return availableItems.filter(
      (item) =>
        String(item.name || '').toLowerCase().includes(q) ||
        String(item.itemCode || '').toLowerCase().includes(q)
    );
  }, [availableItems, itemSearch]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handleOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    const handleEscape = (e) => {
      if (e.key === 'Escape') setDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    setTimeout(() => searchInputRef.current?.focus(), 0);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [dropdownOpen]);

  const qtyNumber = Math.max(0, Number.parseInt(quantity, 10) || 0);
  const previewTotal = selectedItem ? qtyNumber * Number(selectedItem.price || 0) : 0;
  const isClosed = Boolean(booking?.isCheckedOut || ['cancelled', 'rejected', 'checked-out'].includes(booking?.status));
  const canSubmit = Boolean(selectedItem && qtyNumber >= 1 && qtyNumber <= selectedItem.availableQuantity && !isClosed && !submitting);

  const handleIssue = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;

    try {
      setSubmitting(true);
      await api.post('/api/inventory/booking/items/issue', {
        bookingId,
        items: [{ itemId: selectedItem.itemId, quantity: qtyNumber, price: selectedItem.price }],
        note: note.trim(),
      });
      toast.success('Supply issued and deducted from inventory');
      setSelectedItemId('');
      setItemSearch('');
      setDropdownOpen(false);
      setQuantity('1');
      setNote('');
      await Promise.all([loadAvailable(), loadIssues(1)]);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to issue supply');
    } finally {
      setSubmitting(false);
    }
  };

  const guestName = booking
    ? `${booking.userId?.firstName || ''} ${booking.userId?.lastName || ''}`.trim() || 'Guest'
    : '—';

  const roomsLabel = booking
    ? `${Array.isArray(booking.roomIds) && booking.roomIds.length
        ? booking.roomIds.map((r) => (r?.roomNumber ? `Room ${r.roomNumber}` : '')).filter(Boolean).join(', ') || '—'
        : '—'}${booking.bedId?.bedNumber ? ` / Bed ${booking.bedId.bedNumber}` : ''}`
    : '—';

  const bookingRef = booking?.bookingId || (bookingId ? String(bookingId).slice(-8).toUpperCase() : '');

  const rows = useMemo(() => {
    const flattened = [];
    for (const issue of issues) {
      for (const item of issue.items || []) {
        const lineTotal = Number(item.quantity || 0) * Number(item.price || 0);
        flattened.push({
          key: `${issue._id}-${item.itemId?._id || item.itemId}`,
          createdAt: issue.createdAt,
          name: item.itemId?.name || 'Item',
          itemCode: item.itemId?.itemCode || '—',
          unit: item.itemId?.unit || '',
          quantity: item.quantity,
          price: item.price,
          total: lineTotal,
          billingStatus: issue.billingStatus || 'UNBILLED',
          note: issue.note || '—',
        });
      }
    }
    return flattened;
  }, [issues]);

  return (
    <div className="bi-page">
      <header className="bi-header">
        <div className="bi-header-left">
          <h1 className="bi-title">Room Supplies</h1>
          {bookingRef && <span className="bi-ref-badge">{bookingRef}</span>}
        </div>
        <button type="button" className="bi-back-btn" onClick={() => navigate(-1)}>
          <ArrowLeft size={16} strokeWidth={1.5} />
          <span>Back</span>
        </button>
      </header>

      <section className="bi-meta-strip">
        <div className="bi-meta-item">
          <span>Guest</span>
          <strong>{guestName}</strong>
        </div>
        <div className="bi-meta-item">
          <span>Room / Bed</span>
          <strong>{roomsLabel}</strong>
        </div>
        <div className="bi-meta-item">
          <span>Property</span>
          <strong>{booking?.guestHouseId?.guestHouseName || '—'}</strong>
        </div>
        <div className="bi-meta-item">
          <span>Unbilled Supplies Total</span>
          <strong>{currency(unbilledTotal)}</strong>
        </div>
      </section>

      <section className="bi-card">
        <div className="bi-card-head">
          <h2 className="bi-card-title">Assign Inventory Item</h2>
        </div>
        {isClosed ? (
          <div className="bi-empty">This booking is closed or cancelled. New supplies cannot be issued.</div>
        ) : (
          <form className="bi-form-grid" onSubmit={handleIssue}>
            <div className="bi-field">
              <label htmlFor="bi-item-select" className="bi-label">Inventory item</label>
              <div className="bi-combobox" ref={dropdownRef}>
                <button
                  id="bi-item-select"
                  type="button"
                  className={`bi-combobox-trigger${dropdownOpen ? ' bi-combobox-trigger--open' : ''}`}
                  onClick={() => setDropdownOpen((open) => !open)}
                  disabled={loading || submitting}
                  aria-haspopup="listbox"
                  aria-expanded={dropdownOpen}
                >
                  <span className={selectedItem ? undefined : 'bi-combobox-placeholder'} style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {selectedItem
                      ? `${selectedItem.name}${selectedItem.itemCode ? ` (${selectedItem.itemCode})` : ''} — ${currency(selectedItem.price)}`
                      : 'Select item from inventory'}
                  </span>
                </button>
                <ChevronDown
                  size={16}
                  strokeWidth={1.5}
                  className={`bi-combobox-chevron${dropdownOpen ? ' bi-combobox-chevron--open' : ''}`}
                />

                {dropdownOpen && (
                  <div className="bi-combobox-menu">
                    <div className="bi-combobox-search-wrap">
                      <Search size={14} strokeWidth={1.75} className="bi-combobox-search-icon" />
                      <input
                        ref={searchInputRef}
                        type="text"
                        className="bi-combobox-search"
                        placeholder="Search by item name or code"
                        value={itemSearch}
                        onChange={(e) => setItemSearch(e.target.value)}
                      />
                    </div>
                    <div className="bi-combobox-list" role="listbox">
                      {filteredItems.length === 0 ? (
                        <div className="bi-combobox-empty">No matching items in stock</div>
                      ) : (
                        filteredItems.map((item) => {
                          const isSelected = String(item.itemId) === String(selectedItemId);
                          return (
                            <button
                              key={item.itemId}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              className={`bi-combobox-option${isSelected ? ' bi-combobox-option--selected' : ''}`}
                              onClick={() => {
                                setSelectedItemId(String(item.itemId));
                                setQuantity('1');
                                setItemSearch('');
                                setDropdownOpen(false);
                              }}
                            >
                              <span className="bi-combobox-option-main">
                                <span className="bi-combobox-option-name">{item.name}</span>
                                {item.itemCode && <span className="bi-combobox-option-code">{item.itemCode}</span>}
                              </span>
                              <span className="bi-combobox-option-meta">
                                <span>{currency(item.price)}</span>
                                <span>Stock: {item.availableQuantity}</span>
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="bi-field">
              <label htmlFor="bi-qty" className="bi-label">Qty</label>
              <input
                id="bi-qty"
                type="number"
                min="1"
                max={selectedItem?.availableQuantity || 1}
                className="bi-input bi-input--num"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                disabled={!selectedItem || submitting}
              />
            </div>

            <div className="bi-field">
              <span className="bi-label">Amount</span>
              <div className="bi-preview-box">{currency(previewTotal)}</div>
            </div>

            <div className="bi-field">
              <label htmlFor="bi-note" className="bi-label">Note</label>
              <input
                id="bi-note"
                type="text"
                className="bi-input"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional note"
                disabled={submitting}
              />
            </div>

            <button type="submit" className="bi-submit-btn" disabled={!canSubmit}>
              {submitting ? (
                <>
                  <Loader2 size={16} strokeWidth={1.5} className="co-spin" />
                  <span>Issuing</span>
                </>
              ) : (
                <>
                  <PackagePlus size={16} strokeWidth={1.5} />
                  <span>Issue Item</span>
                </>
              )}
            </button>
          </form>
        )}
      </section>

      <section className="bi-card">
        <div className="bi-card-head">
          <h2 className="bi-card-title">Issued Supplies Ledger</h2>
          <span className="bi-ref-badge">{totalCount} entries</span>
        </div>

        <div className="bi-table-wrap">
          {loading ? (
            <div className="bi-empty">Loading supplies</div>
          ) : rows.length === 0 ? (
            <div className="bi-empty">No supplies issued for this booking yet.</div>
          ) : (
            <table className="bi-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Item</th>
                  <th>Code</th>
                  <th className="bi-num">Qty</th>
                  <th className="bi-num">Unit Price</th>
                  <th className="bi-num">Total</th>
                  <th>Billing</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key}>
                    <td>{formatDateTime(row.createdAt)}</td>
                    <td>{row.name}</td>
                    <td>{row.itemCode}</td>
                    <td className="bi-num">{row.quantity} {row.unit}</td>
                    <td className="bi-num">{currency(row.price)}</td>
                    <td className="bi-num">{currency(row.total)}</td>
                    <td>
                      <span className={`bi-badge ${row.billingStatus === 'BILLED' ? 'bi-badge--billed' : 'bi-badge--unbilled'}`}>
                        {row.billingStatus}
                      </span>
                    </td>
                    <td>{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {totalCount > 0 && (
          <div className="bi-pagination">
            <span>Page {page} of {totalPages}</span>
            <div className="bi-pagination-btns">
              <button
                type="button"
                className="bi-page-btn"
                disabled={page <= 1}
                onClick={() => loadIssues(page - 1)}
              >
                Prev
              </button>
              <button
                type="button"
                className="bi-page-btn"
                disabled={page >= totalPages}
                onClick={() => loadIssues(page + 1)}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
