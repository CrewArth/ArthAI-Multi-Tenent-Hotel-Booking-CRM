import React, { useState, useMemo } from 'react';
import { 
  Search, 
  X, 
  ChevronLeft, 
  ChevronRight, 
  ChevronsLeft, 
  ChevronsRight,
  Inbox,
  Loader2
} from 'lucide-react';
import './DynamicTable.css';

/**
 * StatusBadge Component
 * Renders the modern dot pill from the reference design.
 */
export const StatusBadge = ({ status, label }) => {
  const normStatus = String(status || '').trim().toLowerCase();
  const displayLabel = label || (normStatus ? normStatus.charAt(0).toUpperCase() + normStatus.slice(1) : 'Unknown');

  return (
    <span className={`dt-status-badge ${normStatus}`}>
      <span className="dt-status-dot" />
      {displayLabel}
    </span>
  );
};

/**
 * ActionButton Component
 * Matches the outline action buttons from the reference design (e.g. Edit, Delete).
 */
export const ActionButton = ({ 
  icon, 
  label, 
  onClick, 
  variant = 'default', 
  title, 
  disabled = false,
  className = '' 
}) => {
  return (
    <button
      type="button"
      className={`dt-action-btn ${variant} ${className}`}
      onClick={onClick}
      title={title || label}
      disabled={disabled}
      aria-label={label || title}
    >
      {icon && <span style={{ display: 'inline-flex', alignItems: 'center' }}>{icon}</span>}
      {label && <span>{label}</span>}
    </button>
  );
};

/**
 * AvatarCell Component
 * Renders circular avatar with initials or image, plus primary name and secondary subtitle.
 */
export const AvatarCell = ({ name, subtitle, avatar, initials }) => {
  const displayInitials = initials || (name ? name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() : '?');

  return (
    <div className="dt-avatar-cell">
      {avatar ? (
        <img src={avatar} alt={name || 'Avatar'} className="dt-avatar-img" />
      ) : (
        <div className="dt-avatar-placeholder">
          {displayInitials}
        </div>
      )}
      <div className="dt-avatar-info">
        <span className="dt-avatar-title">{name || '—'}</span>
        {subtitle && <span className="dt-avatar-subtitle">{subtitle}</span>}
      </div>
    </div>
  );
};

/**
 * DynamicTable Component
 * Universal dynamic data table adhering strictly to the reference specification.
 */
export default function DynamicTable({
  columns = [],
  data = [],
  keyField = '_id',
  loading = false,
  emptyMessage = 'No records found.',
  searchable = true,
  searchPlaceholder = 'Search...',
  searchFields = [],
  searchValue: controlledSearchValue,
  onSearchChange: controlledOnSearchChange,
  filters = null,
  headerActions = null,
  title = null,
  selectable = false,
  selectedRows = [],
  onSelectRow,
  onSelectAll,
  serverPagination = null,
  defaultPageSize = 10,
  pageSizeOptions = [5, 10, 15, 25, 50],
  className = '',
  fullHeight = false,
  emptyMinHeight = null,
}) {
  // Search state (supports controlled or uncontrolled)
  const [internalSearch, setInternalSearch] = useState('');
  const search = controlledSearchValue !== undefined ? controlledSearchValue : internalSearch;
  const handleSearchChange = (val) => {
    if (controlledOnSearchChange) {
      controlledOnSearchChange(val);
    } else {
      setInternalSearch(val);
    }
  };

  // Client-side pagination state (when serverPagination is not provided)
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);

  // Filter data client-side if server pagination is not used
  const filteredData = useMemo(() => {
    if (serverPagination) return data; // Server handles filtering/pagination
    if (!search.trim()) return data;

    const query = search.trim().toLowerCase();
    return data.filter((item) => {
      if (searchFields && searchFields.length > 0) {
        return searchFields.some((field) => {
          const val = field.split('.').reduce((obj, key) => obj?.[key], item);
          return String(val || '').toLowerCase().includes(query);
        });
      }
      // Default: inspect all scalar properties
      return Object.values(item).some((val) => {
        if (typeof val === 'string' || typeof val === 'number') {
          return String(val).toLowerCase().includes(query);
        }
        return false;
      });
    });
  }, [data, search, searchFields, serverPagination]);

  // Pagination calculation
  const isServer = Boolean(serverPagination);
  const page = isServer ? (serverPagination.page || 1) : currentPage;
  const limit = isServer ? (serverPagination.limit || defaultPageSize) : pageSize;
  const totalRows = isServer ? (serverPagination.totalRows || data.length) : filteredData.length;
  const totalPages = isServer ? (serverPagination.totalPages || Math.ceil(totalRows / limit) || 1) : Math.ceil(totalRows / limit) || 1;

  // Paginated slice for client-side pagination
  const paginatedData = useMemo(() => {
    if (isServer) return data;
    const startIndex = (page - 1) * limit;
    return filteredData.slice(startIndex, startIndex + limit);
  }, [filteredData, page, limit, isServer, data]);

  const handlePageChange = (newPage) => {
    if (newPage < 1 || newPage > totalPages) return;
    if (isServer && serverPagination.onPageChange) {
      serverPagination.onPageChange(newPage);
    } else {
      setCurrentPage(newPage);
    }
  };

  const handleLimitChange = (newLimit) => {
    const lim = Number(newLimit);
    if (isServer && serverPagination.onLimitChange) {
      serverPagination.onLimitChange(lim);
    } else {
      setPageSize(lim);
      setCurrentPage(1);
    }
  };

  // Multi-select row logic
  const allRowKeys = useMemo(() => {
    return (isServer ? data : paginatedData).map((row, idx) => row[keyField] || row.id || idx);
  }, [data, paginatedData, isServer, keyField]);

  const isAllSelected = selectable && allRowKeys.length > 0 && allRowKeys.every(k => selectedRows.includes(k));

  const handleToggleSelectAll = () => {
    if (!onSelectAll) return;
    if (isAllSelected) {
      onSelectAll([]);
    } else {
      onSelectAll(allRowKeys);
    }
  };

  const handleToggleSelectRow = (rowKey) => {
    if (!onSelectRow) return;
    onSelectRow(rowKey);
  };

  // Pagination range display
  const startRowIndex = totalRows === 0 ? 0 : (page - 1) * limit + 1;
  const endRowIndex = Math.min(page * limit, totalRows);

  // Generate page numbers
  const pageNumbers = useMemo(() => {
    const pages = [];
    const maxVisible = 5;
    let start = Math.max(1, page - 2);
    let end = Math.min(totalPages, start + maxVisible - 1);

    if (end - start + 1 < maxVisible) {
      start = Math.max(1, end - maxVisible + 1);
    }

    for (let p = start; p <= end; p++) {
      pages.push(p);
    }
    return pages;
  }, [page, totalPages]);

  const showToolbar = Boolean(title || searchable || filters || headerActions);

  return (
    <div className={`dynamic-table-card ${fullHeight ? 'full-height' : ''} ${className}`}>
      {/* ── Toolbar ── */}
      {showToolbar && (
        <div className="dynamic-table-toolbar">
          <div className="dynamic-table-toolbar-left">
            {title && <div>{title}</div>}
            {filters && <div className="dynamic-table-filters">{filters}</div>}
          </div>

          <div className="dynamic-table-toolbar-right">
            {searchable && (
              <div className="dynamic-table-search-box">
                <Search size={15} className="dynamic-table-search-icon" />
                <input
                  type="text"
                  className="dynamic-table-search-input"
                  placeholder={searchPlaceholder}
                  value={search}
                  onChange={(e) => handleSearchChange(e.target.value)}
                />
                {search && (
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
            )}
            {headerActions && <div>{headerActions}</div>}
          </div>
        </div>
      )}

      {/* ── Table Container ── */}
      <div className="dynamic-table-scroll dynamic-table-root">
        <table className="dynamic-table">
          <thead>
            <tr>
              {selectable && (
                <th className="dynamic-table-checkbox-cell">
                  <input
                    type="checkbox"
                    className="dynamic-table-checkbox"
                    checked={isAllSelected}
                    onChange={handleToggleSelectAll}
                    aria-label="Select all rows"
                  />
                </th>
              )}
              {columns.map((col, idx) => (
                <th
                  key={col.key || idx}
                  style={{
                    textAlign: col.align || 'left',
                    width: col.width || 'auto',
                    minWidth: col.minWidth || col.width || 'auto',
                  }}
                >
                  <div 
                    className="dynamic-table-th-content"
                    style={{
                      justifyContent: col.align === 'right' ? 'flex-end' : col.align === 'center' ? 'center' : 'flex-start',
                      textAlign: col.align || 'left',
                    }}
                  >
                    {col.icon && <span className="dynamic-table-th-icon">{col.icon}</span>}
                    <span>{col.header}</span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td colSpan={columns.length + (selectable ? 1 : 0)} className="dynamic-table-loading">
                  <div className="dynamic-table-loading-wrap">
                    <Loader2 size={24} className="animate-spin text-blue-600" style={{ marginBottom: 8 }} />
                    <span style={{ fontWeight: 500, color: '#64748b' }}>Loading records...</span>
                  </div>
                </td>
              </tr>
            ) : paginatedData.length === 0 ? (
              <tr>
                <td colSpan={columns.length + (selectable ? 1 : 0)} className="dynamic-table-empty">
                  <div 
                    className="dynamic-table-empty-wrap"
                    style={emptyMinHeight ? { minHeight: typeof emptyMinHeight === 'number' ? `${emptyMinHeight}px` : emptyMinHeight } : undefined}
                  >
                    <div className="dynamic-table-empty-icon">
                      <Inbox size={36} />
                    </div>
                    <div style={{ fontWeight: 600, color: '#475569', fontSize: '0.925rem' }}>{emptyMessage}</div>
                  </div>
                </td>
              </tr>
            ) : (
              paginatedData.map((row, rowIdx) => {
                const rowKey = row[keyField] || row.id || rowIdx;
                const isSelected = selectable && selectedRows.includes(rowKey);

                return (
                  <tr key={rowKey} className={isSelected ? 'selected-row' : ''}>
                    {selectable && (
                      <td className="dynamic-table-checkbox-cell">
                        <input
                          type="checkbox"
                          className="dynamic-table-checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelectRow(rowKey)}
                          aria-label={`Select row ${rowIdx + 1}`}
                        />
                      </td>
                    )}
                    {columns.map((col, colIdx) => {
                      const value = col.key ? col.key.split('.').reduce((obj, k) => obj?.[k], row) : undefined;
                      const rendered = col.render ? col.render(row, (page - 1) * limit + rowIdx, row) : (value ?? '—');

                      return (
                        <td
                          key={col.key || colIdx}
                          style={{
                            textAlign: col.align || 'left',
                            width: col.width || 'auto',
                            minWidth: col.minWidth || col.width || 'auto',
                          }}
                        >
                          <div
                            className="dynamic-table-td-content"
                            style={{
                              justifyContent: col.align === 'right' ? 'flex-end' : col.align === 'center' ? 'center' : 'flex-start',
                              textAlign: col.align || 'left',
                            }}
                          >
                            {rendered}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* ── Pagination Footer ── */}
      <div className="dynamic-table-footer">
        <div className="dynamic-table-footer-left">
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span>Rows per page:</span>
            <select
              className="dynamic-table-rows-select"
              value={limit}
              onChange={(e) => handleLimitChange(e.target.value)}
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
          <div>
            <span>
              {totalRows > 0 ? `${startRowIndex}-${endRowIndex} of ${totalRows} rows` : '0 of 0 rows'}
            </span>
          </div>
        </div>

        <div className="dynamic-table-footer-right">
          <button
            type="button"
            className="dynamic-table-page-btn"
            onClick={() => handlePageChange(1)}
            disabled={page <= 1}
            title="First page"
          >
            <ChevronsLeft size={16} />
          </button>
          <button
            type="button"
            className="dynamic-table-page-btn"
            onClick={() => handlePageChange(page - 1)}
            disabled={page <= 1}
            title="Previous page"
          >
            <ChevronLeft size={16} />
          </button>

          {pageNumbers.map((p) => (
            <button
              key={p}
              type="button"
              className={`dynamic-table-page-btn ${p === page ? 'active' : ''}`}
              onClick={() => handlePageChange(p)}
            >
              {p}
            </button>
          ))}

          <button
            type="button"
            className="dynamic-table-page-btn"
            onClick={() => handlePageChange(page + 1)}
            disabled={page >= totalPages}
            title="Next page"
          >
            <ChevronRight size={16} />
          </button>
          <button
            type="button"
            className="dynamic-table-page-btn"
            onClick={() => handlePageChange(totalPages)}
            disabled={page >= totalPages}
            title="Last page"
          >
            <ChevronsRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
