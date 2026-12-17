import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { testCharger } from '@/test/fixtures';
import { ChargerForm } from './ChargerForm';

// Leaflet needs real layout; the picker itself is exercised in the browser check.
vi.mock('./LocationPicker', () => ({
  LocationPicker: () => <div data-testid="location-picker" />,
}));

type Props = Parameters<typeof ChargerForm>[0];

function renderForm(props: Partial<Props> = {}) {
  const onSubmit = vi.fn<Props['onSubmit']>();
  render(
    <ChargerForm
      submitLabel="Save"
      pending={false}
      error={null}
      onSubmit={onSubmit}
      onCancel={() => {}}
      {...props}
    />,
  );
  return { user: userEvent.setup(), onSubmit };
}

const currentStep = () =>
  within(screen.getByRole('navigation', { name: 'Form steps' })).getByRole('button', {
    current: 'step',
  });

describe('ChargerForm', () => {
  it('checks each step before moving on', async () => {
    const { user, onSubmit } = renderForm();

    await user.click(screen.getByRole('button', { name: /next/i }));
    expect(screen.getByRole('region', { name: 'Basics' })).toBeInTheDocument();
    expect(screen.getByLabelText('Title')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Title')).toHaveFocus();

    await user.type(screen.getByLabelText('Title'), 'Home wallbox in Baner');
    await user.type(
      screen.getByLabelText('Description'),
      'A 7.4 kW wallbox in a covered society parking bay.',
    );
    await user.click(screen.getByRole('button', { name: /next/i }));

    expect(screen.getByRole('region', { name: 'Location' })).toBeInTheDocument();
    expect(currentStep()).toHaveTextContent('Location');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('treats Enter on an earlier step as Next, never as saving a half-filled charger', async () => {
    const { user, onSubmit } = renderForm();

    await user.type(screen.getByLabelText('Title'), 'Home wallbox in Baner');
    await user.type(
      screen.getByLabelText('Description'),
      'A 7.4 kW wallbox in a covered society parking bay.',
    );
    await user.type(screen.getByLabelText('Title'), '{Enter}');

    expect(await screen.findByRole('region', { name: 'Location' })).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('lets a host save an edit from any step and jumps to a field the server rejects', async () => {
    const { user, onSubmit } = renderForm({ charger: testCharger, submitLabel: 'Save changes' });

    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(onSubmit).toHaveBeenCalledOnce();
    const [values, onServerError] = onSubmit.mock.calls[0]!;
    expect(values).toMatchObject({
      title: testCharger.title,
      postalCode: '411045',
      latitude: 18.559,
      priceAmount: 8000,
      connectorTypes: ['TYPE_2'],
    });

    onServerError(
      new ApiError(400, 'VALIDATION_ERROR', 'Invalid request', {
        details: [{ path: 'postalCode', message: 'We do not serve this PIN code yet' }],
      }),
    );

    expect(await screen.findByRole('region', { name: 'Location' })).toBeInTheDocument();
    expect(screen.getByText('We do not serve this PIN code yet')).toBeInTheDocument();
  });
});
