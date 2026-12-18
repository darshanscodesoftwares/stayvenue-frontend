import { LanguageSwitcher } from '@/i18n/LanguageSwitcher';
import { demoMode } from '@/services/demoMode';
import { useTranslation } from '@/i18n/useLanguage';
import type { WorkspaceContext } from '@/hooks/useWorkspace';
import {
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings2,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Suspense, useLayoutEffect, useState } from 'react';
import { Loading } from '@/components/ui/Workspace';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { save, errorMessage } from '@/services/api';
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
const nav: NavItem[] = [
  { label: 'Today', path: '/', icon: LayoutDashboard },
  { label: 'Bookings', path: '/bookings', icon: CalendarDays },
  { label: 'Invoices', path: '/invoices', icon: FileText },
  { label: 'Setup', path: '/setup', icon: Settings2, admin: true },
];
const setupLinks = [
  ['Business details', '/setup'],
  ['Rooms', '/setup/rooms'],
  ['Room categories', '/setup/room-categories'],
  ['Party venues', '/setup/event-halls'],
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
    setSigningOut(true);
    try {
      await save('/auth/logout');
      dispatch(signedOut());
    } catch (cause) {
      toast.error(t(errorMessage(cause)));
      setSigningOut(false);
    }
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
            aria-label={appName + ' ' + t('Today')}
            onClick={() => setOpen(false)}
          >
            <span className="brand-mark">
              <Building2 size={21} />
            </span>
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
          {nav
            .filter((item) => !item.admin || user?.role === 'admin')
            .map((item) => itemLink(item))}
        </nav>
        <div className="sidebar-footer">
          <span className="workspace-label">
            <CircleHelp size={17} />
            <span>{t('Staff workspace')}</span>
          </span>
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
