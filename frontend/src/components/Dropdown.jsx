import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check } from 'lucide-react';
import '../styles/dropdown.css';

export const Dropdown = ({
  value,
  onChange,
  options = [],
  placeholder = 'Select an option',
  disabled = false,
  icon: Icon = null,
  size = 'md', 
  fullWidth = true,
  placement = 'auto', 
  error = false,
  id,
  name,
  ariaLabel,
  className = '',
  style = {},
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [menuStyle, setMenuStyle] = useState({});

  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const normalizedOptions = useMemo(
    () =>
      options.map((opt) =>
        typeof opt === 'object' && opt !== null
          ? {
              value: opt.value,
              label: opt.label ?? String(opt.value),
              disabled: Boolean(opt.disabled),
            }
          : { value: opt, label: String(opt), disabled: false }
      ),
    [options]
  );

  const selectedIndex = normalizedOptions.findIndex(
    (opt) => opt.value === value || String(opt.value) === String(value)
  );
  const selectedOption = selectedIndex >= 0 ? normalizedOptions[selectedIndex] : null;

  const updateMenuPosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const estimatedHeight = Math.min(normalizedOptions.length * 38 + 12, 240);
    const spaceBelow = viewportHeight - rect.bottom;
    const spaceAbove = rect.top;

    const openUp =
      placement === 'top' ||
      (placement === 'auto' && spaceBelow < estimatedHeight && spaceAbove > spaceBelow);

    const minWidth = Math.max(rect.width, size === 'sm' ? 110 : 150);
    let left = rect.left;
    if (left + minWidth > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - minWidth - 8);
    }

    if (openUp) {
      setMenuStyle({
        position: 'fixed',
        bottom: `${viewportHeight - rect.top + 6}px`,
        left: `${left}px`,
        minWidth: `${minWidth}px`,
        maxHeight: `${Math.min(240, Math.max(120, spaceAbove - 16))}px`,
      });
    } else {
      setMenuStyle({
        position: 'fixed',
        top: `${rect.bottom + 6}px`,
        left: `${left}px`,
        minWidth: `${minWidth}px`,
        maxHeight: `${Math.min(240, Math.max(120, spaceBelow - 16))}px`,
      });
    }
  }, [normalizedOptions.length, placement, size]);

  useEffect(() => {
    if (!isOpen) return;
    updateMenuPosition();
    setHighlightedIndex(selectedIndex >= 0 ? selectedIndex : 0);

    const handleOutsideClick = (e) => {
      if (
        triggerRef.current &&
        !triggerRef.current.contains(e.target) &&
        menuRef.current &&
        !menuRef.current.contains(e.target)
      ) {
        setIsOpen(false);
      }
    };

    const handleScrollOrResize = () => updateMenuPosition();

    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [isOpen, selectedIndex, updateMenuPosition]);

  const handleSelect = (opt) => {
    if (opt.disabled) return;
    setIsOpen(false);
    if (onChange) {
      onChange(opt.value);
    }
  };

  const handleKeyDown = (e) => {
    if (disabled) return;

    if (e.key === 'Escape') {
      setIsOpen(false);
      return;
    }

    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      } else if (highlightedIndex >= 0 && normalizedOptions[highlightedIndex]) {
        handleSelect(normalizedOptions[highlightedIndex]);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      } else {
        setHighlightedIndex((prev) =>
          prev < normalizedOptions.length - 1 ? prev + 1 : 0
        );
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      } else {
        setHighlightedIndex((prev) =>
          prev > 0 ? prev - 1 : normalizedOptions.length - 1
        );
      }
    }
  };

  const triggerClasses = [
    'ui-dropdown-trigger',
    size === 'sm' ? 'ui-dropdown-sm' : 'ui-dropdown-md',
    isOpen ? 'is-open' : '',
    error ? 'has-error' : '',
    disabled ? 'is-disabled' : '',
    fullWidth ? 'is-full-width' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={`ui-dropdown${fullWidth ? ' is-full-width' : ''}`}
      style={style}
    >
      <button
        ref={triggerRef}
        id={id}
        name={name}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={ariaLabel}
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className={triggerClasses}
      >
        <span className="ui-dropdown-value">
          {Icon && <Icon size={size === 'sm' ? 14 : 16} className="ui-dropdown-icon" />}
          <span className={selectedOption ? 'ui-dropdown-label' : 'ui-dropdown-placeholder'}>
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>
        <ChevronDown
          size={size === 'sm' ? 14 : 16}
          className={`ui-dropdown-chevron${isOpen ? ' is-rotated' : ''}`}
        />
      </button>

      {isOpen &&
        createPortal(
          <ul
            ref={menuRef}
            role="listbox"
            className={`ui-dropdown-menu${size === 'sm' ? ' ui-dropdown-menu-sm' : ''}`}
            style={menuStyle}
          >
            {normalizedOptions.length === 0 ? (
              <li className="ui-dropdown-empty">No options</li>
            ) : (
              normalizedOptions.map((opt, idx) => {
                const isSelected = idx === selectedIndex;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <li
                    key={`${String(opt.value)}-${idx}`}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={opt.disabled}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelect(opt);
                    }}
                    className={[
                      'ui-dropdown-option',
                      isSelected ? 'is-selected' : '',
                      isHighlighted ? 'is-highlighted' : '',
                      opt.disabled ? 'is-disabled' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <span className="ui-dropdown-option-label">{opt.label}</span>
                    {isSelected && <Check size={14} className="ui-dropdown-check" />}
                  </li>
                );
              })
            )}
          </ul>,
          document.body
        )}
    </div>
  );
};

export default Dropdown;
