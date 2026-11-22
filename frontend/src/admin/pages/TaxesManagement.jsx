import React, { useEffect, useState, useMemo } from 'react';
import api from '../../utils/api';
import { toast } from 'react-toastify';
import { 
  Receipt, 
  Percent, 
  Activity, 
  Settings, 
  Power, 
  Trash2,
  Search,
  X,
  Plus
} from 'lucide-react';
import DynamicTable, { StatusBadge, ActionButton } from '../../components/DynamicTable';
import '../styles/taxesManagement.css';

export default function TaxesManagement() {
  const [taxes, setTaxes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', percentage: '' });
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const fetchTaxes = async () => {
    try {
      setLoading(true);
      const res = await api.post('/api/taxes/list');
      setTaxes(res.data.taxes || []);
    } catch (err) {
      console.error(err);
      toast.error('Unable to load taxes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchTaxes(); }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.name || form.percentage === '') return toast.warn('Provide name and percentage');
    try {
      setSubmitting(true);
      const res = await api.post('/api/taxes', { name: form.name, percentage: Number(form.percentage) });
      setTaxes((t) => [res.data.tax, ...t]);
      setForm({ name: '', percentage: '' });
      setShowForm(false);
      toast.success('Tax created');
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || 'Unable to create tax');
    } finally { setSubmitting(false); }
  };

  const handleDelete = async (id) => {
    if (!confirm('Delete this tax?')) return;
    try {
      setDeletingId(id);
      await api.delete(`/api/taxes/${id}`);
      setTaxes((t) => t.filter((tax) => tax._id !== id));
      toast.success('Tax deleted');
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || 'Unable to delete tax');
    } finally {
      setDeletingId(null);
    }
  };

  const handleToggleActive = async (tax) => {
    try {
      const res = await api.patch(`/api/taxes/${tax._id}`, { isActive: !tax.isActive });
      setTaxes((t) => t.map((x) => x._id === tax._id ? res.data.tax : x));
    } catch (err) {
      console.error(err);
      toast.error('Unable to update tax');
    }
  };

  const columns = useMemo(() => [
    {
      key: 'name',
      header: 'Tax Name',
      icon: <Receipt size={13} />,
      minWidth: '200px',
      align: 'left',
      render: (tax) => (
        <span style={{ fontWeight: '700', color: '#0f172a' }}>
          {tax.name}
        </span>
      ),
    },
    {
      key: 'percentage',
      header: 'Percentage',
      icon: <Percent size={13} />,
      width: '140px',
      align: 'center',
      render: (tax) => (
        <span style={{ fontWeight: '600', color: '#2563eb' }}>
          {tax.percentage}%
        </span>
      ),
    },
    {
      key: 'isActive',
      header: 'Status',
      icon: <Activity size={13} />,
      width: '140px',
      align: 'center',
      render: (tax) => (
        <StatusBadge 
          status={tax.isActive ? 'active' : 'inactive'} 
          label={tax.isActive ? 'Active' : 'Inactive'} 
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      icon: <Settings size={13} />,
      align: 'right',
      width: '180px',
      minWidth: '180px',
      render: (tax) => (
        <div className="dt-actions-group" style={{ justifyContent: 'flex-end' }}>
          <ActionButton
            icon={<Power size={13} />}
            label={tax.isActive ? 'Disable' : 'Enable'}
            variant="toggle"
            onClick={() => handleToggleActive(tax)}
          />
          <ActionButton
            icon={<Trash2 size={13} />}
            label="Delete"
            variant="delete"
            disabled={deletingId === tax._id}
            onClick={() => handleDelete(tax._id)}
          />
        </div>
      ),
    },
  ], [deletingId]);

  return (
    <div className="page-root">
      <div className="page-header-row">
        <div>
          <h1 className="page-title">Taxes & Management</h1>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <div className="dynamic-table-search-box">
            <Search size={15} className="dynamic-table-search-icon" />
            <input
              type="text"
              className="dynamic-table-search-input"
              placeholder="Search taxes by name..."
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

          <button 
            type="button" 
            className="btn-primary-cta"
            style={{ padding: '8px 16px', fontSize: '0.875rem' }}
            onClick={() => setShowForm((s) => !s)}
          >
            <Plus size={16} />
            {showForm ? 'Close Form' : 'Add Tax'}
          </button>
        </div>
      </div>

      <DynamicTable
        columns={columns}
        data={taxes}
        keyField="_id"
        loading={loading}
        emptyMessage="No taxes configured yet."
        searchable={false}
        searchValue={search}
        searchFields={['name']}
      />

      {showForm && (
        <div className="taxes-modal-backdrop" onClick={() => setShowForm(false)}>
          <div className="taxes-modal" onClick={(e) => e.stopPropagation()}>
            <div className="taxes-modal-header">
              <h3>Add Tax</h3>
              <button className="taxes-modal-close" onClick={() => setShowForm(false)}>✕</button>
            </div>
            <form className="taxes-form" onSubmit={handleCreate}>
              <label>
                Tax Name
                <input 
                  value={form.name} 
                  placeholder="e.g. GST, Luxury Tax"
                  onChange={(e) => setForm({ ...form, name: e.target.value })} 
                />
              </label>
              <label>
                Tax Percentage (%)
                <input 
                  type="number" 
                  min="0" 
                  step="0.01" 
                  placeholder="e.g. 12"
                  value={form.percentage} 
                  onChange={(e) => setForm({ ...form, percentage: e.target.value })} 
                />
              </label>
              <div style={{ display: 'flex', gap: 8, marginTop: '12px' }}>
                <button type="submit" className="btn-primary-cta" style={{ flex: 1, padding: '9px 16px' }} disabled={submitting}>
                  {submitting ? 'Saving…' : 'Save Tax'}
                </button>
                <button type="button" className="btn-secondary-cta" style={{ flex: 1, padding: '9px 16px' }} onClick={() => setShowForm(false)}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
