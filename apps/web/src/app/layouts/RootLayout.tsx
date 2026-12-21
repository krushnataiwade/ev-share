import { Zap } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration } from 'react-router';
import { UserMenu } from '@/features/auth/components/UserMenu';
import { NotificationBell } from '@/features/bookings/components/NotificationBell';
import { ApiStatus } from '@/features/system/components/ApiStatus';
import { InstallApp } from '@/features/system/components/InstallApp';
import { cn } from 'cn';
import { useAuthStore } from '@/stores/auth';

// Loaded on demand: visitors who are not signed in never download the chat code.
const ChatWidget = lazy(() =>
  import('@/features/assistant/components/ChatWidget').then((m) => ({ default: m.ChatWidget })),
);

/** ChargeMate for signed-in users; a new user (after switching accounts) starts a new chat. */
function SignedInAssistant() {
  const user = useAuthStore((s) => s.user);
  if (!user) return null;
  return (
    <Suspense fallback={null}>
      <ChatWidget key={user.id} name={user.name} />
    </Suspense>
  );
}

/** The bell only for signed-in users (it polls the unread count). */
function SignedInBell() {
  const signedIn = useAuthStore((s) => s.user !== null);
  return signedIn ? <NotificationBell /> : null;
}

export function RootLayout() {
  const signedIn = useAuthStore((s) => s.user !== null);
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:shadow"
      >
        Skip to content
      </a>

      <header className="border-b bg-card/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2 font-display text-lg font-semibold tracking-tight whitespace-nowrap"
          >
            <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
              <Zap className="size-4" aria-hidden="true" />
            </span>
            EV Share
          </Link>
          <div className="flex items-center gap-1 sm:gap-3">
            <nav aria-label="Main">
              <NavLink
                to="/find"
                className="rounded-md px-2 py-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground"
              >
                {/* Short on phones so the header fits on one line. */}
                <span className="sm:hidden">Find</span>
                <span className="hidden sm:inline">Find a charger</span>
              </NavLink>
            </nav>
            <SignedInBell />
            <UserMenu />
          </div>
        </div>
      </header>

      <main id="main" className="flex-1">
        <Outlet />
      </main>

      {/* Signed in: room at the bottom so the chat button covers nothing. */}
      <footer className={cn('border-t bg-card', signedIn && 'pb-16')}>
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="flex flex-wrap gap-x-3 gap-y-1">
            <span>EV Share · early preview: payments and charging are simulated.</span>
            <Link to="/terms" className="underline-offset-4 hover:underline">
              Terms
            </Link>
            <Link to="/privacy" className="underline-offset-4 hover:underline">
              Privacy
            </Link>
          </p>
          <InstallApp />
          <ApiStatus />
        </div>
      </footer>
      <SignedInAssistant />
      <ScrollRestoration />
    </div>
  );
}
