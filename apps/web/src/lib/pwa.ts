import { useSyncExternalStore } from 'react';

/**
 * Installable phone app (ADR-21). The service worker only shows an offline page; it is
 * registered in production builds, so development always loads fresh files.
 */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error: unknown) => {
      console.warn('Service worker registration failed', error);
    });
  });
}

/** Chrome and Edge (Android, desktop) offer installation through this event. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

let installEvent: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
let listening = false;

/**
 * Keeps the browser's install offer for our own "Install the app" button. Called before React
 * starts, because the browser may send the offer very early.
 */
export function listenForInstallPrompt() {
  if (listening) return;
  listening = true;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installEvent = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    installEvent = null;
    notify();
  });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The browser's install offer, or null when there is none (iPhone, already installed…). */
export function useInstallPrompt() {
  const event = useSyncExternalStore(
    subscribe,
    () => installEvent,
    () => null,
  );
  if (!event) return null;
  return async () => {
    installEvent = null;
    notify();
    await event.prompt();
  };
}

/** Opened from the home screen icon rather than in a browser tab. */
export const isInstalled = () =>
  window.matchMedia?.('(display-mode: standalone)').matches === true ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** iPhone and iPad have no install offer: users add the app through Share. */
export const isAppleMobile = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
