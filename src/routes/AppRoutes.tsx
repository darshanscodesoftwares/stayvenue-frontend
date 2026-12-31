import { useTranslation } from '@/i18n/useLanguage';
import axios from 'axios';
import { demoMode } from '@/services/demoMode';
import { lazy, Suspense, useEffect } from 'react';
import { Link, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { ErrorState, Loading } from '@/components/ui/Workspace';
import {
  sessionError,
  signedIn,
  signedOut,
  type Account,
} from '@/features/auth/session';
import { useAppDispatch, useAppSelector } from '@/hooks/store';
import { useWorkspace } from '@/hooks/useWorkspace';
import { WorkspaceLayout } from '@/layouts/WorkspaceLayout';
import { errorMessage, get, isUnreachable, save } from '@/services/api';
import {
  forgetAccount,
  logoutPending,
  logoutSent,
  rememberAccount,
  rememberedAccount,
} from '@/services/offline/session';

const StaffPage = lazy(() =>
  import('@/features/staff/StaffPage').then((module) => ({
    default: module.StaffPage,
  })),
);
const CancellationSettingsPage = lazy(() =>
  import('@/features/settings/CancellationSettingsPage').then((module) => ({
    default: module.CancellationSettingsPage,
  })),
);
const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((module) => ({
    default: module.SettingsPage,
  })),
);
const CatalogPage = lazy(() =>
  import('@/features/rooms/CatalogPage').then((module) => ({
    default: module.CatalogPage,
  })),
);
const ReportsPage = lazy(() =>
  import('@/features/reports/ReportsPage').then((module) => ({
    default: module.ReportsPage,
  })),
);
const PaymentsPage = lazy(() =>
  import('@/features/payments/PaymentsPage').then((module) => ({
    default: module.PaymentsPage,
  })),
);
const InvoiceList = lazy(() =>
  import('@/features/invoices/InvoiceList').then((module) => ({
    default: module.InvoiceList,
  })),
);
const InvoiceEditor = lazy(() =>
  import('@/features/invoices/InvoiceEditor').then((module) => ({
    default: module.InvoiceEditor,
  })),
);
const InvoiceDetail = lazy(() =>
  import('@/features/invoices/InvoiceDetail').then((module) => ({
    default: module.InvoiceDetail,
  })),
);
const RentalsPage = lazy(() =>
  import('@/features/rentals/RentalsPage').then((module) => ({
    default: module.RentalsPage,
  })),
);
const ShopPage = lazy(() =>
  import('@/features/rentals/ShopPage').then((module) => ({
    default: module.ShopPage,
  })),
);
const CustomerPage = lazy(() =>
  import('@/features/customers/CustomerPage').then((module) => ({
    default: module.CustomerPage,
  })),
);
const BookingList = lazy(() =>
  import('@/features/bookings/BookingList').then((module) => ({
    default: module.BookingList,
  })),
);
const BookingEditor = lazy(() =>
  import('@/features/bookings/BookingEditor').then((module) => ({
    default: module.BookingEditor,
  })),
);
const LoginPage = lazy(() =>
  import('@/features/auth/LoginPage').then((module) => ({
    default: module.LoginPage,
  })),
);
const BookingDetail = lazy(() =>
  import('@/features/bookings/BookingDetail').then((module) => ({
    default: module.BookingDetail,
  })),
);
const DashboardPage = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((module) => ({
    default: module.DashboardPage,
  })),
);
function Admin() {
  const t = useTranslation();
  const account = useAppSelector((state) => state.session.account);
  const workspace = useWorkspace();
  return account?.role === 'admin' ? (
    <Outlet context={workspace} />
  ) : (
    <ErrorState message={t('Administrator access is required.')} />
  );
}

export function AppRoutes({ appName }: { appName: string }) {
  const t = useTranslation();
  const dispatch = useAppDispatch();
  const session = useAppSelector((state) => state.session);
  useEffect(() => {
    const controller = new AbortController();
    async function openSession() {
      try {
        // A sign-out made offline reaches the server before anything else.
        if (!demoMode && logoutPending()) {
          await save('/auth/logout');
          logoutSent();
        }
        const account = await get<Account>('/auth/session', controller.signal);
        if (!demoMode) await rememberAccount(account);
        if (!controller.signal.aborted) dispatch(signedIn(account));
      } catch (cause) {
        if (controller.signal.aborted) return;
        if (
          (axios.isAxiosError(cause) && cause.response?.status === 401) ||
          (demoMode && cause instanceof Error && 'demoUnauthorized' in cause)
        ) {
          await forgetAccount();
          dispatch(signedOut());
          return;
        }
        if (isUnreachable(cause)) {
          if (logoutPending()) return void dispatch(signedOut());
          const account = await rememberedAccount();
          if (account) return void dispatch(signedIn(account));
        }
        dispatch(sessionError(errorMessage(cause)));
      }
    }
    void openSession();
    const expired = () =>
      dispatch(sessionError('Your session expired. Sign in to continue.'));
    window.addEventListener('stayvenue:session-expired', expired);
    return () => {
      controller.abort();
      window.removeEventListener('stayvenue:session-expired', expired);
    };
  }, [dispatch]);
  if (!session.checked) return <Loading label={t('Opening SRC…')} />;
  if (!session.account)
    return (
      <Suspense fallback={<Loading label={t('Opening SRC…')} />}>
        <LoginPage appName={appName} sessionIssue={session.error} />
      </Suspense>
    );
  return (
    <Routes>
      <Route element={<WorkspaceLayout appName={appName} />}>
        <Route index element={<DashboardPage />} />
        <Route path="login" element={<Navigate to="/" replace />} />
        <Route path="bookings" element={<BookingList />} />
        <Route path="bookings/new" element={<BookingEditor />} />
        <Route path="bookings/:id" element={<BookingDetail />} />
        <Route path="bookings/:id/edit" element={<BookingEditor />} />
        <Route path="rooms" element={<CatalogPage entity="rooms" />} />
        <Route
          path="room-categories"
          element={<Navigate to="/rooms" replace />}
        />
        <Route
          path="event-halls"
          element={<CatalogPage entity="event-halls" />}
        />
        <Route path="services" element={<CatalogPage entity="services" />} />
        <Route
          path="customers"
          element={<CatalogPage key="customers" entity="customers" />}
        />
        <Route
          path="tenants"
          element={<CatalogPage key="tenants" entity="tenants" />}
        />
        <Route path="tenants/:id" element={<CustomerPage />} />
        <Route
          path="customers/tenants"
          element={<Navigate to="/tenants" replace />}
        />
        <Route path="customers/:id" element={<CustomerPage />} />
        <Route path="invoices" element={<InvoiceList key="booking" />} />
        <Route path="invoices/new" element={<InvoiceEditor />} />
        <Route path="invoices/:id" element={<InvoiceDetail />} />
        <Route path="invoices/:id/edit" element={<InvoiceEditor />} />
        <Route
          path="rental-invoices"
          element={<InvoiceList key="rental" rental />}
        />
        <Route path="rental-invoices/:id" element={<InvoiceDetail />} />
        <Route path="rental-invoices/:id/edit" element={<InvoiceEditor />} />
        <Route path="rentals" element={<RentalsPage />} />
        <Route path="rentals/shops/:id" element={<ShopPage />} />
        <Route path="payments" element={<PaymentsPage />} />
        <Route path="expenses" element={<CatalogPage entity="expenses" />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route element={<Admin />}>
          <Route path="staff" element={<StaffPage />} />
          <Route path="settings" element={<Navigate to="/setup" replace />} />
          <Route path="setup" element={<SettingsPage />} />
          <Route
            path="setup/cancellation"
            element={<CancellationSettingsPage />}
          />
          <Route
            path="setup/rooms"
            element={<CatalogPage entity="rooms" simpleSetup />}
          />
          <Route
            path="setup/room-categories"
            element={<Navigate to="/setup/rooms" replace />}
          />
          <Route
            path="setup/event-halls"
            element={<CatalogPage entity="event-halls" simpleSetup />}
          />
          <Route path="setup/shops" element={<CatalogPage entity="shops" />} />
        </Route>
        <Route
          path="*"
          element={
            <div className="state-box">
              <h1>{t('Page not found')}</h1>
              <Link className="button secondary" to="/">
                {t('Return to Today')}
              </Link>
            </div>
          }
        />
      </Route>
    </Routes>
  );
}
