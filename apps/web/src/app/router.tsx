import { createBrowserRouter } from 'react-router';
import { LandingPage } from '@/features/landing/pages/LandingPage';
import { RootLayout } from './layouts/RootLayout';
import { RouteError } from './RouteError';

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <LandingPage /> },
      { path: '*', element: <RouteError /> },
    ],
  },
]);
