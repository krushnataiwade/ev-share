import type { AvailabilityRule } from '@ev-share/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ScheduleEditor } from './ScheduleEditor';

const evening = (dayOfWeek: number): AvailabilityRule => ({
  dayOfWeek,
  startMinute: 18 * 60,
  endMinute: 22 * 60,
});

function renderEditor(initialRules: AvailabilityRule[] = []) {
  const onSave = vi.fn<(rules: AvailabilityRule[], onSaved: () => void) => void>();
  render(
    <ScheduleEditor
      initialRules={initialRules}
      timezone="Asia/Kolkata"
      pending={false}
      error={null}
      onSave={onSave}
    />,
  );
  return { user: userEvent.setup(), onSave };
}

const saveButton = () => screen.getByRole('button', { name: 'Save schedule' });

describe('ScheduleEditor', () => {
  it('fills weekday evenings from the preset and saves them sorted', async () => {
    const { user, onSave } = renderEditor();
    expect(saveButton()).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Weekday evenings' }));
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    expect(screen.getAllByText('Unavailable')).toHaveLength(2); // Saturday and Sunday

    await user.click(saveButton());
    expect(onSave).toHaveBeenCalledOnce();
    const [rules, onSaved] = onSave.mock.calls[0]!;
    expect(rules).toEqual([1, 2, 3, 4, 5].map(evening));

    onSaved();
    expect(await screen.findByRole('status')).toHaveTextContent('Schedule saved');
    expect(saveButton()).toBeDisabled();
  });

  it("copies Monday's windows to Tuesday–Friday and leaves the weekend alone", async () => {
    const { user, onSave } = renderEditor([evening(1), { ...evening(6), startMinute: 9 * 60 }]);

    await user.click(screen.getByRole('button', { name: 'Copy Monday to Tue–Fri' }));
    await user.click(saveButton());

    expect(onSave.mock.calls[0]![0]).toEqual([
      evening(1),
      evening(2),
      evening(3),
      evening(4),
      evening(5),
      { ...evening(6), startMinute: 9 * 60 },
    ]);
  });

  it('flags a window that ends before it starts and will not save it', async () => {
    const { user, onSave } = renderEditor([evening(1)]);

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Monday window 1 ends' }),
      String(17 * 60),
    );

    expect(screen.getByText('The window must end after it starts')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Monday window 1 ends' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(saveButton()).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('adds a second window straight after the first and removes windows', async () => {
    const { user, onSave } = renderEditor([evening(3)]);

    await user.click(screen.getByRole('button', { name: 'Add time on Wednesday' }));
    expect(screen.getByRole('combobox', { name: 'Wednesday window 2 starts' })).toHaveValue(
      String(22 * 60),
    );

    await user.click(screen.getByRole('button', { name: 'Remove Wednesday window 1' }));
    await user.click(saveButton());
    expect(onSave.mock.calls[0]![0]).toEqual([
      { dayOfWeek: 3, startMinute: 22 * 60, endMinute: 24 * 60 },
    ]);
  });
});
