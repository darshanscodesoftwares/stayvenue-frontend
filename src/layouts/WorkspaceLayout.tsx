import { LanguageSwitcher } from '@/i18n/LanguageSwitcher';
import { demoMode } from '@/services/demoMode';
import { useTranslation } from '@/i18n/useLanguage';
import type { WorkspaceContext } from '@/hooks/useWorkspace';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileText,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptText,
  Settings2,
  Store,
  UsersRound,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  Suspense,
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from 'react';
import { Loading } from '@/components/ui/Workspace';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { save, errorMessage, isUnreachable } from '@/services/api';
import { ConnectionStatus } from '@/components/common/ConnectionStatus';
import {
  getConnection,
  subscribeConnection,
} from '@/services/offline/connection';
import { refresh } from '@/services/offline/snapshot';
import { clearLocalData, deferLogout } from '@/services/offline/session';
import { SyncButton } from '@/components/common/SyncPanel';
import { myEntries, reloadOutbox } from '@/services/offline/outbox';
import { sync } from '@/services/offline/sync';
import { useAppDispatch, useAppSelector } from '@/hooks/store';
import { signedOut } from '@/features/auth/session';
import { useQuery } from '@/hooks/useQuery';
import type { Settings } from '@/types/workspace';

type NavItem = {
  label: string;
  path: string;
  icon: LucideIcon;
  admin?: boolean;
};
const groups: { title: string; items: NavItem[] }[] = [
  {
    title: 'Overview',
    items: [{ label: 'Today', path: '/', icon: LayoutDashboard }],
  },
  {
    title: 'Rooms & hall',
    items: [
      { label: 'Bookings', path: '/bookings', icon: CalendarDays },
      { label: 'Customers', path: '/customers', icon: UsersRound },
      { label: 'Booking invoices', path: '/invoices', icon: FileText },
    ],
  },
  // Rentals need the server, which the browser demo does not have.
  ...(demoMode
    ? []
    : [
        {
          title: 'Shops',
          items: [
            { label: 'Shop rentals', path: '/rentals', icon: Store },
            { label: 'Tenants', path: '/tenants', icon: KeyRound },
            {
              label: 'Rental invoices',
              path: '/rental-invoices',
              icon: ReceiptText,
            },
          ],
        },
      ]),
  {
    title: 'Manage',
    items: [{ label: 'Setup', path: '/setup', icon: Settings2, admin: true }],
  },
];
const nav = groups.flatMap((group) => group.items);
const setupLinks = [
  ['Business details', '/setup'],
  ['Rooms', '/setup/rooms'],
  ['Party venues', '/setup/event-halls'],
  ...(demoMode ? [] : [['Rental shops', '/setup/shops'] as const]),
  ['Cancellation fees', '/setup/cancellation'],
] as const;
export function WorkspaceLayout({ appName }: { appName: string }) {
  const t = useTranslation();
  const user = useAppSelector((state) => state.session.account);
  const dispatch = useAppDispatch();
  const location = useLocation();
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('stayvenue.sidebar') === 'collapsed',
  );
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const settings = useQuery<Settings>('/settings');
  const { online } = useSyncExternalStore(subscribeConnection, getConnection);
  useEffect(() => {
    if (demoMode || !online) return;
    const run = () => void sync();
    // Everything is copied to this device, so it is there when the
    // connection drops. Later loads bring only what changed.
    const copy = () => void sync().then(() => refresh(5 * 60_000));
    copy();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') copy();
      else run();
    }, 30_000);
    // A queued change made while online is sent straight away.
    window.addEventListener('src:changed', run);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('src:changed', run);
    };
  }, [online]);
  const base = location.pathname.split('/').slice(0, 2).join('/');
  const current = nav.find((item) => item.path === base)?.label ?? 'Workspace';
  const initials = user?.name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
  const toggleCollapse = () => {
    const next = !collapsed;
    setCollapsed(next);
    localStorage.setItem('stayvenue.sidebar', next ? 'collapsed' : 'expanded');
  };
  async function logout() {
    const waiting = demoMode ? 0 : myEntries(await reloadOutbox()).length;
    if (
      waiting &&
      !window.confirm(
        t(
          '{0} unsynced changes stay on this device and sync when you sign in again. Sign out?',
          waiting,
        ),
      )
    )
      return;
    setSigningOut(true);
    try {
      await save('/auth/logout');
    } catch (cause) {
      if (!isUnreachable(cause)) {
        toast.error(t(errorMessage(cause)));
        setSigningOut(false);
        return;
      }
      deferLogout();
    }
    await clearLocalData();
    dispatch(signedOut());
  }
  function itemLink(item: NavItem) {
    return (
      <NavLink
        key={item.path}
        to={item.path}
        end={item.path === '/'}
        title={collapsed ? t(item.label) : undefined}
        onClick={() => setOpen(false)}
        className={({ isActive }) => `nav-link${isActive ? ' nav-active' : ''}`}
      >
        <item.icon size={18} strokeWidth={1.8} />
        <span>{t(item.label)}</span>
      </NavLink>
    );
  }
  return (
    <div
      className={`workspace${collapsed ? ' workspace-collapsed' : ''}${open ? ' mobile-nav-open' : ''}`}
    >
      {open && (
        <button
          className="mobile-scrim"
          onClick={() => setOpen(false)}
          aria-label={t('Close navigation')}
        />
      )}
      <aside className="sidebar" aria-label={t('Main navigation')}>
        <div className="sidebar-brand">
          <NavLink
            to="/"
            title={appName}
            aria-label={appName + ' ' + t('Today')}
            onClick={() => setOpen(false)}
          >
            <img className="brand-logo" src="/src-logo.png" alt="SRC" />
            <span className="brand-name">{appName}</span>
          </NavLink>
          <button
            className="icon-button collapse-toggle"
            onClick={toggleCollapse}
            aria-label={collapsed ? t('Expand sidebar') : t('Collapse sidebar')}
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
          <button
            className="icon-button mobile-close"
            onClick={() => setOpen(false)}
            aria-label={t('Close navigation')}
          >
            <X size={19} />
          </button>
        </div>
        <nav className="sidebar-nav">
          {groups.map(({ title, items }) => {
            const visible = items.filter(
              (item) => !item.admin || user?.role === 'admin',
            );
            return (
              visible.length > 0 && (
                <div
                  key={title}
                  className="nav-group"
                  role="group"
                  aria-label={t(title)}
                >
                  <p>{t(title)}</p>
                  {visible.map(itemLink)}
                </div>
              )
            );
          })}
        </nav>
        <div className="sidebar-account">
          <div>
            <span className="avatar">{initials}</span>
            <span className="account-text">
              <strong>{user?.name}</strong>
              <small>
                {user?.role === 'admin' ? t('Administrator') : t('Staff')}
              </small>
            </span>
          </div>
          <LanguageSwitcher />
          <button
            className="button secondary"
            onClick={() => void logout()}
            disabled={signingOut}
          >
            <LogOut size={17} /> {t('Sign out')}
          </button>
        </div>
      </aside>
      <div className="workspace-main">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="icon-button mobile-menu"
              onClick={() => setOpen(true)}
              aria-label={t('Open menu')}
            >
              <Menu size={22} />
            </button>
            <span>{t('Workspace')}</span>
            <ChevronRight size={14} />
            <strong>{t(current)}</strong>
          </div>
          <div className="topbar-account">
            {!demoMode && <ConnectionStatus />}
            {!demoMode && <SyncButton />}
            <LanguageSwitcher />
            <span className="avatar">{initials}</span>
            <span className="account-text">
              <strong>{user?.name}</strong>
              <small>
                {user?.role === 'admin' ? t('Administrator') : t('Staff')}
              </small>
            </span>
            <button
              className="icon-button sign-out"
              title={t('Sign out')}
              aria-label={t('Sign out')}
              onClick={() => void logout()}
              disabled={signingOut}
            >
              <LogOut size={17} />
            </button>
          </div>
        </header>
        <main className="workspace-content">
          {demoMode && (
            <div className="notice mb-3" role="status">
              Sample demonstration · Data is stored only in this browser.
            </div>
          )}
          {base === '/setup' && user?.role === 'admin' && (
            <nav
              className="mini-actions mb-4"
              aria-label={t('Setup navigation')}
            >
              {setupLinks.map(([label, path]) => (
                <NavLink
                  key={path}
                  to={path}
                  end
                  className={({ isActive }) =>
                    `button ${isActive ? 'primary' : 'secondary'}`
                  }
                >
                  {t(label)}
                </NavLink>
              ))}
            </nav>
          )}
          <div className="page-transition" key={location.pathname}>
            <Suspense fallback={<Loading />}>
              <Outlet
                context={
                  {
                    settings: settings.data,
                    settingsError: settings.error,
                    refreshSettings: settings.reload,
                  } satisfies WorkspaceContext
                }
              />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}
