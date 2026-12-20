import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { listenForInstallPrompt } from '@/lib/pwa';
import { InstallApp } from './InstallApp';

beforeAll(() => listenForInstallPrompt());
afterEach(() => vi.unstubAllGlobals());

describe('InstallApp', () => {
  it('shows nothing until the browser offers installation', () => {
    const { container } = render(<InstallApp />);
    expect(container).toBeEmptyDOMElement();
  });

  it('opens the browser install offer from its own button, once', async () => {
    const prompt = vi.fn(async () => {});
    render(<InstallApp />);

    const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt });
    act(() => {
      window.dispatchEvent(offer);
    });
    expect(offer.defaultPrevented).toBe(true);

    await userEvent.setup().click(screen.getByRole('button', { name: 'Install the app' }));
    expect(prompt).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: 'Install the app' })).not.toBeInTheDocument();
  });

  it('explains Add to Home Screen on an iPhone', () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
    });
    render(<InstallApp />);
    expect(screen.getByText(/Install the app: tap/)).toHaveTextContent(
      'Install the app: tap Share then “Add to Home Screen”.',
    );
  });
});
