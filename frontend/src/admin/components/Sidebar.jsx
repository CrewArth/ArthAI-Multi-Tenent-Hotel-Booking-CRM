import "../styles/sidebar.css";
import { NavLink } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useSelector } from 'react-redux';
import { useEffect, useRef } from 'react';
import { superAdminSidebarData, adminSidebarData } from '../utils/sidebarData';
import { useSidebar } from '../context/SidebarContext';

const SETTINGS_ID = 'MC_SETTINGS';
const AI_KB_ID = 'MC_AI_KNOWLEDGE_BASE';
const PG_ID = 'MC_PAYMENT_GATEWAY';

const Sidebar = () => {
  const user = useSelector((state) => state.auth.user);
  const aiChatbotEnabled = useSelector((state) => state.siteSettings.aiChatbotEnabled);
  const onlinePaymentEnabled = useSelector((state) => state.siteSettings.onlinePaymentEnabled);
  const role = String(user?.role || '').toUpperCase();
  const { open, close } = useSidebar();
  const sidebarRef = useRef(null);

  const isHotelAdmin = role === 'HOTEL_ADMIN' || role === 'HOTEL-ADMIN';
  const sidebarDataset = role === 'ADMIN' ? adminSidebarData : superAdminSidebarData;

  const navItems = sidebarDataset.filter((item) => {
    if (item.id === SETTINGS_ID) return false;
    if (item.id === AI_KB_ID && !aiChatbotEnabled) return false;
    if (item.id === PG_ID && !onlinePaymentEnabled) return false;
    return true;
  });
  const settingsItem = isHotelAdmin ? null : sidebarDataset.find((item) => item.id === SETTINGS_ID);

  // Close sidebar when clicking outside on mobile
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (
        open && window.matchMedia('(max-width: 768px)').matches &&
        sidebarRef.current &&
        !sidebarRef.current.contains(e.target) &&
        !e.target.closest('.sidebar-burger-nav')
      ) {
        close();
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [open, close]);

  const renderLink = (item) => (
    <li key={item.id} className="nav-item">
      <NavLink
        to={item.navigate}
        className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
        onClick={() => { if (window.matchMedia('(max-width: 768px)').matches) close(); }}
        title={item.name}
        aria-label={item.name}
      >
        <item.icon size={20} />
        <span>{item.name}</span>
        <ChevronRight size={16} className="arrow-icon" />
      </NavLink>
    </li>
  );

  return (
    <>
      {/* Overlay backdrop for mobile */}
      {open && (
        <div
          className="sidebar-overlay"
          onClick={close}
          aria-hidden="true"
        />
      )}

      <aside
        id="app-sidebar"
        ref={sidebarRef}
        className={`sidebar${open ? ' sidebar--open' : ''}`}
      >
        <nav className="sidebar-nav">
          {/* Main navigation items */}
          <ul className="nav-list">
            {navItems.map(renderLink)}
          </ul>

          {/* Settings pinned at the bottom with a divider (if present) */}
          {settingsItem && (
            <>
              <div className="sidebar-divider" />
              <ul className="nav-list">
                {renderLink(settingsItem)}
              </ul>
            </>
          )}
        </nav>
      </aside>
    </>
  );
};

export default Sidebar;
