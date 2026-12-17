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
        ],
      },
      { path: '*', element: <RouteError /> },
    ],
  },
]);
