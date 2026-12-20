/**
 * Éditeur de planning : fuseau vide, minuit, enregistrement, saving, copie Tous.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ScheduleEditor } from '@/components/availabilities/ScheduleEditor';
import type { ProviderSchedule } from '@/lib/types/schedule.types';

const schedule: ProviderSchedule = {
  id: 's1',
  host: 'p1',
  name: 'Semaine',
  timeZone: '',
  isDefault: false,
  rules: [{ days: [1], start: '24:00', end: '24:00' }],
  overrides: [],
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

afterEach(() => {
  vi.useRealTimers();
});

describe('ScheduleEditor — branches restantes', () => {
  it('garde un fuseau vide et affiche 23:59 pour un début à minuit', () => {
    render(<ScheduleEditor schedule={schedule} onSave={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByLabelText('Lundi début 1')).toHaveValue('23:59');
    expect(screen.getByLabelText('Lundi fin 1')).toHaveValue('23:59');
    expect(screen.getByRole('option', { name: 'Africa/Abidjan' })).toBeInTheDocument();
  });

  it('enregistre via submit, affiche le loading et copie vers tous les jours', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <ScheduleEditor
        schedule={{
          ...schedule,
          timeZone: 'Africa/Douala',
          name: 'Nuit',
          rules: [{ days: [1], start: '09:00', end: '12:00' }],
        }}
        onSave={onSave}
        onCancel={vi.fn()}
        saving
      />,
    );
    expect(screen.getByRole('button', { name: 'Enregistrement…' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Copier' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tous' }));
    expect(screen.getByLabelText('Dimanche début 1')).toHaveValue('09:00');

    fireEvent.submit(screen.getByRole('button', { name: 'Enregistrement…' }).closest('form')!);
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Nuit',
          rules: [{ days: [0, 1, 2, 3, 4, 5, 6], start: '09:00', end: '12:00' }],
        }),
      ),
    );
  });

  it('ajoute une exception, met à jour la plage puis refuse une plage inversée', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T10:00:00Z'));
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <ScheduleEditor
        schedule={{
          ...schedule,
          timeZone: 'Europe/Paris',
          rules: [{ days: [2], start: '08:00', end: '10:00' }],
        }}
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    );
    const section = screen.getByRole('heading', { name: 'Exceptions de dates' }).closest('section')!;
    fireEvent.click(within(section).getByRole('button', { name: 'Ajouter' }));
    vi.useRealTimers();

    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une plage' }));
    const times = within(section).getAllByDisplayValue(/^\d\d:\d\d$/);
    fireEvent.change(times[0]!, { target: { value: '14:00' } });
    fireEvent.change(times[1]!, { target: { value: '13:00' } });
    fireEvent.submit(section.closest('form')!);
    expect(await screen.findByRole('alert')).toHaveTextContent('Override 2026-12-18');
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(times[1]!, { target: { value: '16:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Marquer indisponible' }));
    expect(screen.getByText('Indisponible toute la journée')).toBeInTheDocument();
  });

  it('désactive un jour puis le réactive avec le créneau par défaut', () => {
    render(
      <ScheduleEditor
        schedule={{
          ...schedule,
          timeZone: 'Africa/Douala',
          rules: [{ days: [3], start: '10:00', end: '11:00' }],
        }}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByLabelText('Disponible le Mercredi'));
    expect(screen.queryByLabelText('Mercredi début 1')).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Disponible le Mercredi'));
    expect(screen.getByLabelText('Mercredi début 1')).toHaveValue('09:00');
    fireEvent.click(screen.getAllByRole('button', { name: 'Ajouter' })[0]!);
    expect(screen.getByLabelText('Mercredi début 2')).toHaveValue('09:00');
    fireEvent.click(screen.getAllByRole('button', { name: 'Supprimer ce créneau' })[0]!);
    expect(screen.queryByLabelText('Mercredi début 2')).not.toBeInTheDocument();
  });
});
