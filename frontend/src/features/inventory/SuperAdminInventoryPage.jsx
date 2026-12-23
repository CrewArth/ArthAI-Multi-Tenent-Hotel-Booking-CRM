import { useCallback, useEffect, useState, useMemo } from 'react';
import { toast } from 'react-toastify';
import api from '../../utils/api';
import { inventoryUnits } from '../../utils/svgutils';
import EditInventoryItemModal from './EditInventoryItemModal';
import DynamicTable, { StatusBadge, ActionButton, AvatarCell } from '../../components/DynamicTable';
import { 
  Hash, 
  Tag, 
  Package, 
  Layers, 
  Scale, 
  Building, 
  Activity, 
  IndianRupee, 
  Settings, 
  Edit2, 
  Trash2, 
  User, 
  Check, 
  X as XIcon 
} from 'lucide-react';
import './inventory.css';

const INITIAL_FORM = { name: '', itemCode: '', description: '', unit: 'piece', quantity: '', price: '0', costPrice: '', isChargeable: false, scope: 'central', guestHouseId: '' };
const PAGE_SIZE = 10;

export default function SuperAdminInventoryPage() {
  const [tab, setTab] = useState('inventory');
  const [showForm, setShowForm] = useState(false);
  const [reviewAction, setReviewAction] = useState(null);
  const [editingItem, setEditingItem] = useState(null);
  const [deletingItem, setDeletingItem] = useState(null);
  const [inventory, setInventory] = useState([]);
  const [requests, setRequests] = useState([]);
  const [hotels, setHotels] = useState([]);
  const [form, setForm] = useState(INITIAL_FORM);
  const [inventoryPage, setInventoryPage] = useState(1);
  const [requestPage, setRequestPage] = useState(1);
  const [inventoryPages, setInventoryPages] = useState(1);
  const [requestPages, setRequestPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState('');
  const [activeSearch, setActiveSearch] = useState('');

  const loadInventory = useCallback(async (page = inventoryPage, searchValue = activeSearch) => {
    setLoading(true);
    try {
      const response = await api.post('/api/inventory/list', { page, search: searchValue });
      setInventory(response.data?.inventory || []);
      setInventoryPage(response.data?.currentPage || page);
      setInventoryPages(response.data?.totalPages || 1);
    } catch (error) { toast.error(error.response?.data?.message || 'Failed to load inventory'); }
    finally { setLoading(false); }
  }, [inventoryPage, activeSearch]);

  const loadRequests = useCallback(async (page = requestPage) => {
    setLoading(true);
    try {
      const response = await api.post('/api/inventory/requests/list', { page });
      setRequests(response.data?.requests || []);
      setRequestPage(response.data?.currentPage || page);
      setRequestPages(response.data?.totalPages || 1);
    } catch (error) { toast.error(error.response?.data?.message || 'Failed to load requests'); }
    finally { setLoading(false); }
  }, [requestPage]);

  useEffect(() => { api.post('/api/guesthouses/list').then((response) => setHotels(Array.isArray(response.data) ? response.data : [])).catch(() => toast.error('Failed to load hotels')); }, []);
  useEffect(() => { if (tab === 'inventory') loadInventory(1); else loadRequests(1); }, [tab]);

  const submitItem = async (event) => {
    event.preventDefault();
    if (form.scope === 'hotel' && !form.guestHouseId) return toast.warn('Select a hotel');
    if (!/^[A-Z0-9_-]{1,20}$/.test(form.itemCode)) return toast.warn('Item code must be 1–20 letters, numbers, hyphens, or underscores');
    try {
      setSubmitting(true);
      await api.post('/api/inventory/items/add', { ...form, quantity: Number(form.quantity), price: form.isChargeable ? Number(form.price) : 0, costPrice: Number(form.costPrice), guestHouseId: form.scope === 'hotel' ? form.guestHouseId : undefined });
      setForm(INITIAL_FORM);
      setShowForm(false);
      toast.success('Inventory added');
      loadInventory(1);
    } catch (error) { toast.error(error.response?.data?.message || 'Failed to add inventory'); }
    finally { setSubmitting(false); }
  };

  const reviewRequest = async () => {
    if (!reviewAction) return;
    const { requestId, action } = reviewAction;
    try {
      await api.post(`/api/inventory/requests/${requestId}/${action}`);
      toast.success(`Request ${action === 'cancel' ? 'cancelled' : 'approved'}`);
      setReviewAction(null);
      loadRequests(requestPage);
      loadInventory(1);
    } catch (error) { toast.error(error.response?.data?.message || `Failed to ${action} request`); }
  };

  const deleteInventoryItem = async () => {
    if (!deletingItem) return;
    try {
      setSubmitting(true);
      await api.post(`/api/inventory/items/${deletingItem._id}/delete`);
      setDeletingItem(null);
      toast.success('Inventory item deleted');
      loadInventory(inventory.length === 1 && inventoryPage > 1 ? inventoryPage - 1 : inventoryPage);
    } catch (error) { toast.error(error.response?.data?.message || 'Failed to delete inventory item'); }
    finally { setSubmitting(false); }
  };

  const submitSearch = (event) => {
    event.preventDefault();
    const nextSearch = search.trim();
    setActiveSearch(nextSearch);
    loadInventory(1, nextSearch);
  };

  return <section className="inventory-page">
    <div className="inventory-heading"><h1>Inventory Management</h1>{tab === 'inventory' && <button className="inventory-primary" onClick={() => setShowForm(true)}>Add Item</button>}</div>
    <div className="inventory-tabs"><button className={tab === 'inventory' ? 'active' : ''} onClick={() => setTab('inventory')}>Inventory</button><button className={tab === 'requests' ? 'active' : ''} onClick={() => setTab('requests')}>Item Requests</button>{tab === 'inventory' && <form className="inventory-search" role="search" onSubmit={submitSearch}><input type="search" aria-label="Search inventory" placeholder="Search by item name or description" value={search} onChange={(event) => setSearch(event.target.value)} /><button type="submit">Search</button></form>}</div>
    {tab === 'inventory' && <InventoryTable inventory={inventory} loading={loading} page={inventoryPage} pages={inventoryPages} onPage={loadInventory} showHotel showCostPrice onEdit={setEditingItem} onDelete={setDeletingItem} />}
    {tab === 'requests' && <RequestTable requests={requests} loading={loading} page={requestPage} pages={requestPages} onPage={loadRequests} onReview={(requestId, action) => setReviewAction({ requestId, action })} />}
    {showForm && <div className="inventory-modal-backdrop" onClick={() => setShowForm(false)}><form className="inventory-modal" onSubmit={submitItem} onClick={(event) => event.stopPropagation()}>
      <div className="inventory-modal-header"><h2>Add Item</h2><button type="button" onClick={() => setShowForm(false)}>×</button></div>
      <div className="inventory-modal-form">
        <label className="inventory-field inventory-field--wide"><span>Item Name</span><input required placeholder="e.g. Bath Towel" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label className="inventory-field"><span>Item Code</span><input required maxLength="20" placeholder="BT-001" value={form.itemCode} onChange={(e) => setForm({ ...form, itemCode: e.target.value.replace(/[^a-z0-9_-]/gi, '').toUpperCase().slice(0, 20) })} /></label>
        <label className="inventory-field inventory-checkbox"><input type="checkbox" checked={form.isChargeable} onChange={(e) => setForm({ ...form, isChargeable: e.target.checked, price: e.target.checked ? '' : '0' })} /><span>Chargeable to hotel</span></label>
        <label className="inventory-field inventory-field--wide"><span>Description <em>Optional</em></span><input placeholder="Add a short item description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <label className="inventory-field"><span>Unit</span><select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>{inventoryUnits.map((unit) => <option key={unit.value} value={unit.value}>{unit.label}</option>)}</select></label>
        <label className="inventory-field"><span>Quantity</span><input required min="0" step="1" type="number" placeholder="0" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></label>
        <label className="inventory-field"><span>Price charged to hotel</span><div className="inventory-currency-input"><span>₹</span><input required min="0" step="0.01" type="number" placeholder="0.00" disabled={!form.isChargeable} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></div></label>
        <label className="inventory-field"><span>Cost Price</span><div className="inventory-currency-input"><span>₹</span><input required min="0" step="0.01" type="number" placeholder="0.00" value={form.costPrice} onChange={(e) => setForm({ ...form, costPrice: e.target.value })} /></div></label>
        <label className="inventory-field inventory-field--wide"><span>Inventory Location</span><select value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value, guestHouseId: '' })}><option value="central">Central stock</option><option value="hotel">Specific hotel</option></select></label>
        {form.scope === 'hotel' && <label className="inventory-field inventory-field--wide"><span>Hotel</span><select required value={form.guestHouseId} onChange={(e) => setForm({ ...form, guestHouseId: e.target.value })}><option value="">Select hotel</option>{hotels.map((hotel) => <option key={hotel._id} value={hotel._id}>{hotel.guestHouseName}</option>)}</select></label>}
      </div>
      <div className="inventory-actions"><button type="button" className="inventory-secondary" onClick={() => setShowForm(false)}>Cancel</button><button className="inventory-primary" disabled={submitting}>{submitting ? 'Saving...' : 'Save Item'}</button></div>
    </form></div>}
    {editingItem && <EditInventoryItemModal entry={editingItem} onClose={() => setEditingItem(null)} onSaved={() => { setEditingItem(null); loadInventory(inventoryPage); }} />}
    {deletingItem && <div className="inventory-modal-backdrop" onClick={() => setDeletingItem(null)}><div className="inventory-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="delete-inventory-title" onClick={(event) => event.stopPropagation()}>
      <div className="inventory-confirm-icon cancel">!</div>
      <h2 id="delete-inventory-title">Delete inventory item?</h2>
      <div className="inventory-confirm-copy">Remove {deletingItem.itemId?.name || 'this item'} from {deletingItem.guestHouseId?.guestHouseName || 'central stock'}? Past requests and issues will remain.</div>
      <div className="inventory-confirm-actions"><button className="inventory-secondary" type="button" onClick={() => setDeletingItem(null)}>Go Back</button><button className="inventory-danger" type="button" disabled={submitting} onClick={deleteInventoryItem}>{submitting ? 'Deleting...' : 'Delete Item'}</button></div>
    </div></div>}
    {reviewAction && <div className="inventory-modal-backdrop" onClick={() => setReviewAction(null)}><div className="inventory-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="inventory-confirm-title" onClick={(event) => event.stopPropagation()}>
      <div className={`inventory-confirm-icon ${reviewAction.action}`}>{reviewAction.action === 'approve' ? '✓' : '!'}</div>
      <h2 id="inventory-confirm-title">{reviewAction.action === 'approve' ? 'Approve Item Request?' : 'Cancel Item Request?'}</h2>
      <div className="inventory-confirm-copy">{reviewAction.action === 'approve' ? 'The requested inventory will be issued to the hotel.' : 'This request will be cancelled and will not be issued.'}</div>
      <div className="inventory-confirm-actions"><button className="inventory-secondary" type="button" onClick={() => setReviewAction(null)}>Go Back</button><button className={reviewAction.action === 'approve' ? 'inventory-primary' : 'inventory-danger'} type="button" onClick={reviewRequest}>{reviewAction.action === 'approve' ? 'Approve Request' : 'Cancel Request'}</button></div>
    </div></div>}
  </section>;
}

export function InventoryTable({ 
  inventory, 
  loading, 
  page, 
  pages, 
  onPage, 
  showHotel = false, 
  showCostPrice = false, 
  selectable = false, 
  selection = {}, 
  onSelect, 
  onEdit, 
  onDelete 
}) {
  const showActions = Boolean(onEdit && onDelete);

  const columns = useMemo(() => {
    const cols = [];

    cols.push({
      key: '_srNo',
      header: 'Sr.',
      icon: <Hash size={13} />,
      width: '65px',
      align: 'center',
      render: (_, index) => (
        <span style={{ fontWeight: '600', color: '#64748b' }}>
          {(page - 1) * PAGE_SIZE + index + 1}
        </span>
      ),
    });

    if (selectable) {
      cols.push({
        key: '_select',
        header: 'Select',
        width: '60px',
        align: 'center',
        render: (entry) => (
          <input
            type="checkbox"
            className="dynamic-table-checkbox"
            checked={Boolean(selection[entry.itemId?._id])}
            onChange={(e) => onSelect?.(entry, e.target.checked)}
            aria-label={`Select ${entry.itemId?.name || 'item'}`}
          />
        ),
      });
    }

    cols.push(
      {
        key: 'itemCode',
        header: 'Item Code',
        icon: <Tag size={13} />,
        width: '120px',
        align: 'center',
        render: (entry) => (
          <span className="inventory-initials">
            {entry.itemId?.itemCode || '—'}
          </span>
        ),
      },
      {
        key: 'name',
        header: 'Item',
        icon: <Package size={13} />,
        minWidth: '180px',
        align: 'left',
        render: (entry) => (
          <div>
            <div style={{ fontWeight: '600', color: '#0f172a' }}>
              {entry.itemId?.name || 'Deleted item'}
            </div>
            {entry.itemId?.description && (
              <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>
                {entry.itemId.description}
              </div>
            )}
          </div>
        ),
      },
      {
        key: 'quantity',
        header: 'Available',
        icon: <Layers size={13} />,
        width: '100px',
        align: 'center',
        render: (entry) => (
          <span style={{ fontWeight: '700', color: '#0f172a' }}>
            {entry.quantity}
          </span>
        ),
      },
      {
        key: 'unit',
        header: 'Unit',
        icon: <Scale size={13} />,
        width: '90px',
        align: 'center',
        render: (entry) => (
          <span style={{ color: '#475569', textTransform: 'capitalize' }}>
            {entry.itemId?.unit || '—'}
          </span>
        ),
      }
    );

    if (showHotel) {
      cols.push({
        key: 'hotel',
        header: 'Location',
        icon: <Building size={13} />,
        width: '140px',
        align: 'left',
        render: (entry) => (
          <span style={{ fontWeight: '500', color: '#334155' }}>
            {entry.guestHouseId?.guestHouseName || 'Central'}
          </span>
        ),
      });
    }

    cols.push(
      {
        key: 'charge',
        header: 'Charge',
        icon: <Activity size={13} />,
        width: '120px',
        align: 'center',
        render: (entry) => (
          <StatusBadge 
            status={entry.itemId?.isChargeable === false ? 'available' : 'warning'} 
            label={entry.itemId?.isChargeable === false ? 'Free' : 'Chargeable'} 
          />
        ),
      },
      {
        key: 'price',
        header: 'Price',
        icon: <IndianRupee size={13} />,
        width: '110px',
        align: 'right',
        render: (entry) => (
          <span style={{ fontWeight: '600', color: '#0f172a' }}>
            {entry.itemId?.isChargeable === false ? 'Free' : `₹${Number(entry.price || 0).toFixed(2)}`}
          </span>
        ),
      }
    );

    if (showCostPrice) {
      cols.push({
        key: 'costPrice',
        header: 'Cost Price',
        icon: <IndianRupee size={13} />,
        width: '110px',
        align: 'right',
        render: (entry) => (
          <span style={{ color: '#475569' }}>
            ₹{Number(entry.costPrice || 0).toFixed(2)}
          </span>
        ),
      });
    }

    if (showActions) {
      cols.push({
        key: 'actions',
        header: 'Actions',
        icon: <Settings size={13} />,
        width: '160px',
        minWidth: '160px',
        align: 'right',
        render: (entry) => (
          <div className="dt-actions-group" style={{ justifyContent: 'flex-end' }}>
            <ActionButton
              icon={<Edit2 size={13} />}
              label="Edit"
              variant="edit"
              disabled={!entry.itemId}
              onClick={() => onEdit?.(entry)}
            />
            <ActionButton
              icon={<Trash2 size={13} />}
              label="Delete"
              variant="delete"
              onClick={() => onDelete?.(entry)}
            />
          </div>
        ),
      });
    }

    return cols;
  }, [page, selectable, selection, showHotel, showCostPrice, showActions, onSelect, onEdit, onDelete]);

  return (
    <DynamicTable
      columns={columns}
      data={inventory}
      keyField="_id"
      loading={loading}
      emptyMessage="No inventory found."
      searchable={false}
      serverPagination={{
        page,
        totalPages: pages,
        totalRows: pages * PAGE_SIZE,
        limit: PAGE_SIZE,
        onPageChange: onPage,
      }}
    />
  );
}

function RequestTable({ requests, loading, page, pages, onPage, onReview }) {
  const columns = useMemo(() => [
    {
      key: 'hotel',
      header: 'Hotel',
      icon: <Building size={13} />,
      width: '150px',
      align: 'left',
      render: (request) => (
        <span style={{ fontWeight: '600', color: '#0f172a' }}>
          {request.guestHouseId?.guestHouseName || '—'}
        </span>
      ),
    },
    {
      key: 'items',
      header: 'Items',
      icon: <Package size={13} />,
      minWidth: '220px',
      align: 'left',
      render: (request) => (
        <span style={{ color: '#334155', fontSize: '0.8125rem' }}>
          {request.items?.map((item) => `${item.itemId?.name || 'Item'} × ${item.quantity} @ ₹${Number(item.price).toFixed(2)}`).join(', ') || '—'}
        </span>
      ),
    },
    {
      key: 'requestedBy',
      header: 'Requested By',
      icon: <User size={13} />,
      width: '190px',
      align: 'left',
      render: (request) => (
        <AvatarCell
          name={`${request.requestedBy?.firstName || ''} ${request.requestedBy?.lastName || ''}`.trim() || request.requestedBy?.email || 'User'}
          subtitle={request.requestedBy?.email || null}
        />
      ),
    },
    {
      key: 'status',
      header: 'Status',
      icon: <Activity size={13} />,
      width: '130px',
      align: 'center',
      render: (request) => (
        <StatusBadge 
          status={request.status?.toLowerCase()} 
          label={request.status} 
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      icon: <Settings size={13} />,
      width: '180px',
      minWidth: '180px',
      align: 'right',
      render: (request) => (
        <div className="dt-actions-group" style={{ justifyContent: 'flex-end' }}>
          {request.status === 'PENDING' ? (
            <>
              <ActionButton
                icon={<Check size={13} />}
                label="Approve"
                variant="approve"
                onClick={() => onReview?.(request._id, 'approve')}
              />
              <ActionButton
                icon={<XIcon size={13} />}
                label="Cancel"
                variant="reject"
                onClick={() => onReview?.(request._id, 'cancel')}
              />
            </>
          ) : (
            <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>No actions</span>
          )}
        </div>
      ),
    },
  ], [onReview]);

  return (
    <DynamicTable
      columns={columns}
      data={requests}
      keyField="_id"
      loading={loading}
      emptyMessage="No item requests found."
      searchable={false}
      serverPagination={{
        page,
        totalPages: pages,
        totalRows: pages * PAGE_SIZE,
        limit: PAGE_SIZE,
        onPageChange: onPage,
      }}
    />
  );
}

export function Pagination({ page, pages, onPage }) { 
  return null; 
}
