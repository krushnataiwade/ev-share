import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { safeRedirectPath } from '@/features/auth/hooks';
import { useAuthStore } from '@/stores/auth';
import { testSession } from '@/test/fixtures';
import { GuestOnly, RequireAuth } from './guards';

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <Where /> },
      {
        path: '/login',
        element: (
          <GuestOnly>
            <Where />
          </GuestOnly>
        ),
      },
      {
        path: '/account',
        element: (
          <RequireAuth>
            <Where />
          </RequireAuth>
        ),
      },
      {
        path: '/admin',
        element: (
          <RequireAuth roles={['ADMIN']}>
            <Where />
          </RequireAuth>
        ),
      },
      { path: '/bookings', element: <Where /> },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
}

const signIn = () => useAuthStore.getState().setSession(testSession());
const where = () => screen.getByTestId('where').textContent;

describe('RequireAuth', () => {
  it('waits while the session is being restored', () => {
    renderAt('/account');
    expect(screen.getByRole('status')).toHaveTextContent('Checking your session');
  });

  it('sends anonymous visitors to login, remembering where they were going', () => {
    useAuthStore.getState().clear();
    renderAt('/account?tab=vehicles');
    expect(where()).toBe('/login?next=%2Faccount%3Ftab%3Dvehicles');
  });

  it('renders the page for a signed-in user', () => {
    signIn();
    renderAt('/account');
    expect(where()).toBe('/account');
  });

  it('sends users without the required role home', () => {
    signIn();
    renderAt('/admin');
    expect(where()).toBe('/');
  });
});

describe('GuestOnly', () => {
  it('shows the page to anonymous visitors', () => {
    useAuthStore.getState().clear();
    renderAt('/login');
    expect(where()).toBe('/login');
  });

  it('forwards signed-in users to a same-site ?next= path', () => {
    signIn();
    renderAt('/login?next=%2Fbookings');
    expect(where()).toBe('/bookings');
  });

  it('ignores an off-site ?next= and goes to the account page', () => {
    signIn();
    renderAt('/login?next=%2F%2Fevil.example');
    expect(where()).toBe('/account');
  });
});

describe('safeRedirectPath', () => {
  it.each([
    ['/account', '/account'],
    ['/chargers/1?from=map', '/chargers/1?from=map'],
    ['//evil.example', '/'],
    ['/\\evil.example', '/'],
    ['https://evil.example', '/'],
    ['account', '/'],
    [null, '/'],
  ])('%s → %s', (input, expected) => {
    expect(safeRedirectPath(input)).toBe(expected);
  });
});
