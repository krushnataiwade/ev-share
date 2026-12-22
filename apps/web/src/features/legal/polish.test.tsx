import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { PageLoading } from '@/components/PageLoading';
import { DeleteAccountCard } from '@/features/account/components/DeleteAccountCard';
import { SafetyChecklist } from '@/features/chargers/components/SafetyChecklist';
import { SAFETY_CHECKS } from '@/features/chargers/safety';
import { fail } from '@/test/fixtures';
import { PrivacyPage, TermsPage } from './pages/LegalPages';

describe('terms and privacy', () => {
  it('say payments are simulated and what is shared with whom', () => {
    render(
      <MemoryRouter>
        <TermsPage />
        <PrivacyPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Terms of use' })).toBeInTheDocument();
    expect(screen.getAllByText(/simulated/).length).toBeGreaterThan(0);
    expect(screen.getByText(/never their email or phone/)).toBeInTheDocument();
    expect(
      screen.getByText(/ChargeMate.*sends your messages.*Google’s Gemini/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Meter photos are sent to Google’s Gemini/)).toBeInTheDocument();
    expect(screen.getByText(/gate pass link shows the driver’s first name/)).toBeInTheDocument();
  });
});

describe('SafetyChecklist', () => {
  it('reports when every box is ticked', async () => {
    function Harness() {
      const [checks, setChecks] = useState<boolean[]>([]);
      const all = SAFETY_CHECKS.every((_, i) => checks[i]);
      return (
        <>
          <SafetyChecklist checked={checks} onChange={setChecks} />
          <p>{all ? 'ready' : 'not yet'}</p>
        </>
      );
    }
    render(<Harness />);
    const user = userEvent.setup();
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(SAFETY_CHECKS.length);
    for (const box of boxes.slice(0, -1)) await user.click(box);
    expect(screen.getByText('not yet')).toBeInTheDocument();
    await user.click(boxes.at(-1)!);
    expect(screen.getByText('ready')).toBeInTheDocument();
  });
});

describe('DeleteAccountCard', () => {
  it('asks for the password and shows why it was refused', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      fail(422, 'BUSINESS_RULE_VIOLATION', 'You have 1 open booking (as a driver or a host).'),
    );
    vi.stubGlobal('fetch', fetchMock);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <DeleteAccountCard />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Delete account…' }));
    const submit = screen.getByRole('button', { name: 'Delete my account for good' });
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText('Type your password to confirm'), 'secret-pass');
    await user.click(submit);

    expect(await screen.findByText(/1 open booking/)).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect([String(url), init?.method, init?.body]).toEqual([
      '/api/v1/users/me',
      'DELETE',
      JSON.stringify({ password: 'secret-pass' }),
    ]);
  });
});

describe('PageLoading', () => {
  it('keeps a text label for screen readers', () => {
    render(<PageLoading label="Loading chargers…" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading chargers…');
  });
});
