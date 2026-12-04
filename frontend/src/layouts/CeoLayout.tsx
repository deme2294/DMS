import { useState, useEffect, useMemo, useCallback, startTransition, Suspense } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import Sidebar from '../components/Sidebar/Sidebar';
import NotificationCenter from '../components/NotificationCenter';
import ConnectionStatus from '../components/ConnectionStatus/ConnectionStatus';
import ThemeToggle from '../components/ThemeToggle/ThemeToggle';
import UserDropdown from './UserDropdown';
import styles from './CeoLayout.module.css';

const ROUTE_TITLES: Record<string, string> = {
  '/ceo/dashboard': 'Command Center',
  '/ceo/analytics': 'Executive Analytics',
  '/ceo/approvals': 'Executive Approvals',
  '/ceo/tickets': 'Incident Oversight',
  '/ceo/departments': 'Department Operations',
  '/ceo/tenants': 'Tenants & Accounts',
  '/ceo/users': 'Executive Directory',
  '/ceo/reports': 'Reports & Analytics',
  '/ceo/notices': 'Executive Notices',
  '/ceo/chat': 'Executive Chat',
  '/ceo/notifications': 'Notifications',
  '/ceo/profile': 'Executive Profile',
};

export default function CeoLayout() {
  const navigate = useNavigate();
  const location = useLocation();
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
    return matchedPrefix ? ROUTE_TITLES[matchedPrefix] : 'Executive Suite';
  }, [location.pathname]);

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
        roleOverride="ceo"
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
                  <path d="M12.5 15L7.5 10L12.5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </button>
              <div className={styles.mobileBrandTitle} title={`ITPC • ${currentSectionTitle}`}>
                <span className={styles.mobileBrandAccent}>ITPC</span> {currentSectionTitle.replace(/^Executive\s+/, '')}
              </div>
            </div>

            <div className={styles.topBarCenter}>
              <div className={styles.systemHeaderBrand}>
                <div className={styles.executivePillBadge}>
                  <ShieldCheckIcon className={styles.executivePillIcon} />
                  <span className={styles.executivePillText}>EXECUTIVE COMMAND</span>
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
