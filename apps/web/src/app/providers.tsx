import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { refreshSession } from '@/lib/api';

/** Restores a previous login from the httpOnly refresh cookie once, when the app starts. */
function SessionBootstrap() {
  useEffect(() => {
    void refreshSession();
  }, []);
  return null;
}

/** App-wide providers. TanStack Query owns all server state (ADR-16). */
export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000, refetchOnWindowFocus: false },
        },
      }),
  );
  return (
    <QueryClientProvider client={queryClient}>
      <SessionBootstrap />
      {children}
    </QueryClientProvider>
  );
}
