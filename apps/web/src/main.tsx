import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { AppProviders } from './app/providers';
import { router } from './app/router';
import { listenForInstallPrompt, registerServiceWorker } from './lib/pwa';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element in index.html');

listenForInstallPrompt();
registerServiceWorker();

createRoot(root).render(
  <StrictMode>
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);
