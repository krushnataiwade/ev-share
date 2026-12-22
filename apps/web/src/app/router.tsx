import { createBrowserRouter } from 'react-router';
import { PageLoading } from '@/components/PageLoading';
import { LandingPage } from '@/features/landing/pages/LandingPage';
import { GuestOnly, RequireAuth } from './guards';
import { RootLayout } from './layouts/RootLayout';
import { RouteError } from './RouteError';

/**
 * The landing page ships in the main bundle; everything behind sign-in is loaded on demand,
 * which keeps the first visit light on mobile connections.
 */
export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    errorElement: <RouteError />,
    // Shown while a lazy page loads on a cold start (e.g. opening /account directly).
    hydrateFallbackElement: <PageLoading />,
    children: [
      { index: true, element: <LandingPage /> },
      {
        path: 'find',
        lazy: async () => ({
          Component: (await import('@/features/discovery/pages/FindChargersPage')).FindChargersPage,
        }),
      },
      {
        path: 'terms',
        lazy: async () => ({
          Component: (await import('@/features/legal/pages/LegalPages')).TermsPage,
        }),
      },
      {
        path: 'privacy',
        lazy: async () => ({
          Component: (await import('@/features/legal/pages/LegalPages')).PrivacyPage,
        }),
      },
      {
        // Public listing page (drafts answer 404 to everyone but their host).
        path: 'chargers/:id',
        lazy: async () => ({
          Component: (await import('@/features/chargers/pages/ChargerDetailPage'))
            .ChargerDetailPage,
        }),
      },
      {
        // Society gate pass: public, the guard has no account. The signed link is the permission.
        path: 'gate/:id/:signature',
        lazy: async () => ({
          Component: (await import('@/features/bookings/pages/GatePassPage')).GatePassPage,
        }),
      },
      {
        element: <GuestOnly />,
        children: [
          {
            path: 'login',
            lazy: async () => ({
              Component: (await import('@/features/auth/pages/LoginPage')).LoginPage,
            }),
          },
          {
            path: 'register',
            lazy: async () => ({
              Component: (await import('@/features/auth/pages/RegisterPage')).RegisterPage,
            }),
          },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            path: 'account',
            lazy: async () => ({
              Component: (await import('@/features/account/pages/AccountPage')).AccountPage,
            }),
          },
          {
            path: 'bookings',
            lazy: async () => ({
              Component: (await import('@/features/bookings/pages/MyBookingsPage')).MyBookingsPage,
            }),
          },
          {
            path: 'favorites',
            lazy: async () => ({
              Component: (await import('@/features/trust/pages/FavoritesPage')).FavoritesPage,
            }),
          },
          {
            // Drivers, the charger's host and admins; anyone else gets 404 from the API.
            path: 'bookings/:id',
            lazy: async () => ({
              Component: (await import('@/features/bookings/pages/BookingPage')).BookingPage,
            }),
          },
          {
            // Shows the become-a-host card to users who are not hosts yet.
            path: 'host',
            lazy: async () => ({
              Component: (await import('@/features/hosts/pages/HostDashboardPage'))
                .HostDashboardPage,
            }),
          },
        ],
      },
      {
        element: <RequireAuth roles={['ADMIN']} />,
        children: [
          {
            path: 'admin',
            lazy: async () => ({
              Component: (await import('@/features/admin/pages/AdminPage')).AdminPage,
            }),
          },
        ],
      },
      {
        element: <RequireAuth roles={['HOST']} />,
        children: [
          {
            path: 'host/bookings',
            lazy: async () => ({
              Component: (await import('@/features/bookings/pages/HostBookingsPage'))
                .HostBookingsPage,
            }),
          },
          {
            path: 'host/chargers/new',
            lazy: async () => ({
              Component: (await import('@/features/chargers/pages/NewChargerPage')).NewChargerPage,
            }),
          },
          {
            path: 'host/chargers/:id',
            lazy: async () => ({
              Component: (await import('@/features/chargers/pages/ManageChargerPage'))
                .ManageChargerPage,
            }),
          },
          {
            path: 'host/chargers/:id/edit',
            lazy: async () => ({
              Component: (await import('@/features/chargers/pages/EditChargerPage'))
                .EditChargerPage,
            }),
          },
        ],
      },
      { path: '*', element: <RouteError /> },
    ],
  },
]);
