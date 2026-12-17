import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { GuestOnly } from '@/app/guards';
import { useAuthStore } from '@/stores/auth';
import { fail, ok, testSession } from '@/test/fixtures';
import { LoginPage } from './LoginPage';

function renderLogin(path = '/login') {
  useAuthStore.getState().clear();
  const router = createMemoryRouter(
    [
      {
        path: '/login',
        element: (
          <GuestOnly>
            <LoginPage />
          </GuestOnly>
        ),
      },
      { path: '/account', element: <h1>Account page</h1> },
      { path: '/bookings', element: <h1>Bookings page</h1> },
    ],
    { initialEntries: [path] },
  );
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

describe('LoginPage', () => {
  it('validates on the client before calling the API', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const user = renderLogin();

    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Enter your password')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('signs in and continues to the ?next= page', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(ok(testSession())));
    vi.stubGlobal('fetch', fetchMock);
    const user = renderLogin('/login?next=%2Fbookings');

    await user.type(screen.getByLabelText('Email'), '  Asha@Example.com ');
    await user.type(screen.getByLabelText('Password'), 'violet-kettle-orbit');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('heading', { name: 'Bookings page' })).toBeInTheDocument();
    const body = JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string);
    expect(body).toEqual({ email: 'asha@example.com', password: 'violet-kettle-orbit' });
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it('shows the server message when the credentials are wrong', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockImplementation(() =>
          Promise.resolve(fail(401, 'UNAUTHENTICATED', 'Email or password is incorrect.')),
        ),
    );
    const user = renderLogin();

    await user.type(screen.getByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
    expect(useAuthStore.getState().status).toBe('anonymous');
  });
});
