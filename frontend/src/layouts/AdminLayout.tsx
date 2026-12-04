import { useState, useEffect, useMemo, useCallback, startTransition, Suspense } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  ShieldCheckIcon,
  BuildingOffice2Icon,
  UserGroupIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';
import Sidebar from '../components/Sidebar/Sidebar';
import NotificationCenter from '../components/NotificationCenter';
import ConnectionStatus from '../components/ConnectionStatus/ConnectionStatus';
import ThemeToggle from '../components/ThemeToggle/ThemeToggle';
import UserDropdown from './UserDropdown';
import { useAuth } from '../context/AuthContext';
import styles from './AdminLayout.module.css';

const ROUTE_TITLES: Record<string, string> = {
  // Admin
  '/admin/dashboard': 'Admin Command Center',
  '/admin/analytics': 'Analytics & Performance',
  '/admin/users': 'User Management',
  '/admin/users/create': 'Create User',
  '/admin/tenants': 'Tenant Management',
  '/admin/tenants/create': 'Create Tenant',
  '/admin/departments': 'Department Operations',
  '/admin/departments/create': 'Create Department',
  '/admin/matrix': 'Routing Matrix',
  '/admin/tickets': 'Incident Management',
  '/admin/tickets/duplicates': 'Duplicate & Merged Hub',
  '/admin/ticket-categories': 'Category Management',
  '/admin/sla': 'SLA Policies',
  '/admin/chat': 'Support Chat',
  '/admin/notifications': 'Notifications',
  '/admin/notices': 'Broadcast Notices',
  '/admin/notices/create': 'Publish Notice',
  '/admin/knowledge': 'Knowledge Base',
  '/admin/knowledge/create': 'Create Article',
  '/admin/knowledge/approval': 'KB Approvals',
  '/admin/knowledge/categories': 'KB Categories',
  '/admin/knowledge/statistics': 'KB Statistics',
  '/admin/knowledge/my-articles': 'My Articles',
  '/admin/feedback': 'Feedback Desk',
  '/admin/reports': 'System Reports',
  '/admin/audit': 'Audit & Ledger',
  '/admin/profile': 'My Profile',

  // Manager
  '/manager/dashboard': 'Manager Dashboard',
  '/manager/analytics': 'Department Analytics',
  '/manager/departments': 'Department Operations',
  '/manager/matrix': 'Routing Matrix',
  '/manager/tickets': 'Department Incidents',
  '/manager/tickets/duplicates': 'Duplicate & Merged Hub',
  '/manager/ticket-categories': 'Ticket Categories',
  '/manager/notices': 'Department Notices',
  '/manager/feedback': 'Feedback Desk',
  '/manager/knowledge': 'Knowledge Base',
  '/manager/knowledge/create': 'Create Article',
  '/manager/knowledge/approval': 'KB Approvals',
  '/manager/knowledge/my-articles': 'My Articles',
  '/manager/reports': 'Department Reports',
  '/manager/chat': 'Department Chat',
  '/manager/notifications': 'Notifications',
  '/manager/profile': 'Manager Profile',

  // Staff
  '/staff/dashboard': 'Staff Workspace',
  '/staff/tickets': 'Assigned Incidents',
  '/staff/notices': 'Staff Notices',
  '/staff/feedback': 'Service Feedback',
  '/staff/knowledge': 'Knowledge Base',
  '/staff/knowledge/create': 'Create Article',
  '/staff/knowledge/my-articles': 'My Articles',
  '/staff/chat': 'Team Chat',
  '/staff/notifications': 'Notifications',
  '/staff/profile': 'Staff Profile',

  // Tenant
  '/tenant/dashboard': 'Tenant Portal',
  '/tenant/tickets': 'My Support Tickets',
  '/tenant/tickets/create': 'Submit Ticket',
  '/tenant/notices': 'Organization Notices',
  '/tenant/feedback': 'Service Feedback',
  '/tenant/feedback/create': 'Submit Feedback',
  '/tenant/knowledge': 'Knowledge Base',
  '/tenant/chat': 'Direct Support Chat',
  '/tenant/notifications': 'Notifications',
  '/tenant/profile': 'Organization Profile',
};

const ROLE_BADGES: Record<string, { label: string; className: string; Icon: React.ComponentType<{ className?: string }> }> = {
  admin: {
    label: 'CENTRAL ADMINISTRATION',
    className: styles.rolePillAdmin,
    Icon: ShieldCheckIcon,
  },
  manager: {
    label: 'DEPARTMENT MANAGER',
    className: styles.rolePillManager,
    Icon: BuildingOffice2Icon,
  },
  staff: {
    label: 'SUPPORT WORKSPACE',
    className: styles.rolePillStaff,
    Icon: WrenchScrewdriverIcon,
  },
  tenant: {
    label: 'TENANT PORTAL',
    className: styles.rolePillTenant,
    Icon: UserGroupIcon,
  },
};

export default function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    return localStorage.getItem('dms_sidebar_collapsed') === 'true';
  });

  const toggleCollapse = useCallback(() => {
    startTransition(() => {
      setIsCollapsed((prev) => {
        const next = !prev;
        localStorage.setItem('dms_sidebar_collapsed', String(next));
        return next;
      });
    });
  }, []);

  const closeMobileSidebar = useCallback(() => {
    setMobileSidebarOpen((prev) => (prev ? false : prev));
  }, []);

  const currentSectionTitle = useMemo(() => {
    if (ROUTE_TITLES[location.pathname]) {
      return ROUTE_TITLES[location.pathname];
    }

    const matchedPrefix = Object.keys(ROUTE_TITLES)
      .filter((k) => location.pathname.startsWith(k + '/'))
      .sort((a, b) => b.length - a.length)[0];
    return matchedPrefix ? ROUTE_TITLES[matchedPrefix] : 'Management System';
  }, [location.pathname]);

  const userRoleKey = (user?.role || 'admin').toLowerCase();
  const roleBadge = ROLE_BADGES[userRoleKey] || ROLE_BADGES.admin;
  const RoleBadgeIcon = roleBadge.Icon;

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileSidebarOpen(false);
  }, [location.pathname]);

  // Lock body scrolling only when mobile drawer state requires it
  useEffect(() => {
    if (!mobileSidebarOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileSidebarOpen]);


  // Handle Escape key to close mobile drawer
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mobileSidebarOpen) {
        setMobileSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileSidebarOpen]);

  const isChatPage = location.pathname.endsWith('/chat');

  return (
    <div className={styles.layout}>
      <Sidebar
        isOpenMobile={mobileSidebarOpen}
        onCloseMobile={closeMobileSidebar}
        isCollapsed={isCollapsed}
        onToggleCollapse={toggleCollapse}
      />

      <div className={`${styles.main} ${isCollapsed ? styles.mainCollapsed : ''}`}>
        <header className={styles.topBar}>
          <div className={styles.topBarMainRow}>
            <div className={styles.topBarLeft}>
              <button
                type="button"
                onClick={() => setMobileSidebarOpen((prev) => !prev)}
                className={styles.hamburgerBtn}
                aria-label={mobileSidebarOpen ? 'Close navigation sidebar' : 'Open navigation sidebar'}
                aria-expanded={mobileSidebarOpen}
                title={mobileSidebarOpen ? 'Close navigation' : 'Open navigation'}
              >
                {mobileSidebarOpen ? (
                  <svg className={styles.hamburgerIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M6 18L18 6M6 6l12 12" />
                  </svg>
                ) : (
                  <svg className={styles.hamburgerIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 6h18M3 12h18M3 18h18" />
                  </svg>
                )}
              </button>
              <button
                type="button"
                onClick={() => navigate(-1)}
                className={styles.backBtn}
                aria-label="Go back"
                title="Go back"
              >
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M12.5 15L7.5 10L12.5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <div className={styles.mobileBrandTitle} title={`ITPC • ${currentSectionTitle}`}>
                <span className={styles.mobileBrandAccent}>ITPC</span> {currentSectionTitle}
              </div>
            </div>

            <div className={styles.topBarCenter}>
              <div className={styles.systemHeaderBrand}>
                <div className={`${styles.rolePillBadge} ${roleBadge.className}`}>
                  <RoleBadgeIcon className={styles.rolePillIcon} />
                  <span>{roleBadge.label}</span>
                </div>
                <h1 className={styles.systemHeaderTitle}>
                  <span className={styles.systemHeaderAccent}>ITPC</span>
                  <span className={styles.systemHeaderHelpDesk}> HELP DESK</span>
                </h1>
                <span className={styles.systemHeaderDivider}>•</span>
                <span className={styles.systemHeaderSub}>{currentSectionTitle}</span>
              </div>
            </div>

            <div className={styles.topBarActionsRight}>
              <ConnectionStatus />
              <ThemeToggle />
              <NotificationCenter />
              <UserDropdown />
            </div>
          </div>
        </header>
        <main className={`${styles.content} ${isChatPage ? styles.contentChat : ''}`}>
          <Suspense
            fallback={
              <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted, #64748b)', fontSize: '0.95rem' }}>
                Loading view...
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
