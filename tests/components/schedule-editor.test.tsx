/**
 * Éditeur de planning : jours, créneaux, copie entre jours, exceptions de dates
 * et validation avant enregistrement.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ScheduleEditor } from '@/components/availabilities/ScheduleEditor';
import type { ProviderSchedule } from '@/lib/types/schedule.types';

const schedule: ProviderSchedule = {
  id: 's1',
  host: 'p1',
  name: 'Semaine',
  timeZone: 'Africa/Douala',
  isDefault: false,
  rules: [{ days: [1], start: '09:00', end: '12:00' }],
  overrides: [{ date: '2026-12-25', ranges: [] }],
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

function setup(overrides: Partial<ProviderSchedule> = {}) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  const onCancel = vi.fn();
  render(<ScheduleEditor schedule={{ ...schedule, ...overrides }} onSave={onSave} onCancel={onCancel} />);
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
  return { onSave, onCancel, save };
}

describe('ScheduleEditor', () => {
  it('pré-remplit le formulaire et enregistre sans modification', async () => {
    const { onSave, save } = setup();
    expect(screen.getByLabelText('Nom')).toHaveValue('Semaine');
    expect(screen.getByLabelText('Fuseau horaire')).toHaveValue('Africa/Douala');
    expect(screen.getByLabelText('Disponible le Lundi')).toBeChecked();
    expect(screen.getByLabelText('Disponible le Mardi')).not.toBeChecked();
    expect(screen.getByLabelText('Lundi début 1')).toHaveValue('09:00');
    expect(screen.getByText('Indisponible toute la journée')).toBeInTheDocument();

    save();
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        name: 'Semaine',
        timeZone: 'Africa/Douala',
        isDefault: false,
        rules: [{ days: [1], start: '09:00', end: '12:00' }],
        overrides: [{ date: '2026-12-25', ranges: [] }],
      }),
    );
  });

  it('garde un fuseau inconnu parmi les choix et modifie nom, fuseau et défaut', async () => {
    const { onSave, save } = setup({ timeZone: 'Pacific/Fakaofo' });
    const tz = screen.getByLabelText('Fuseau horaire');
    expect(within(tz).getByRole('option', { name: 'Pacific/Fakaofo' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: '  Été  ' } });
    fireEvent.change(tz, { target: { value: 'Europe/Paris' } });
    fireEvent.click(screen.getByLabelText('Planning par défaut'));
    save();
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Été', timeZone: 'Europe/Paris', isDefault: true })),
    );
  });

  it('active, modifie, ajoute et supprime des créneaux', async () => {
    const { onSave, save } = setup({ overrides: [] });
    fireEvent.click(screen.getByLabelText('Disponible le Mardi'));
    expect(screen.getByLabelText('Mardi début 1')).toHaveValue('09:00');
    expect(screen.getByLabelText('Mardi fin 1')).toHaveValue('17:00');

    fireEvent.change(screen.getByLabelText('Mardi début 1'), { target: { value: '08:00' } });
    fireEvent.change(screen.getByLabelText('Mardi fin 1'), { target: { value: '10:00' } });

    fireEvent.click(screen.getByLabelText('Disponible le Lundi'));
    expect(screen.queryByLabelText('Lundi début 1')).not.toBeInTheDocument();

    const addButtons = screen.getAllByRole('button', { name: 'Ajouter' });
    fireEvent.click(addButtons[0]!);
    expect(screen.getByLabelText('Mardi début 2')).toHaveValue('09:00');
    fireEvent.click(screen.getAllByRole('button', { name: 'Supprimer ce créneau' })[1]!);
    expect(screen.queryByLabelText('Mardi début 2')).not.toBeInTheDocument();

    save();
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ rules: [{ days: [2], start: '08:00', end: '10:00' }], overrides: [] })),
    );
  });

  it('affiche 23:59 pour une fin à minuit', () => {
    setup({ rules: [{ days: [3], start: '18:00', end: '24:00' }] });
    expect(screen.getByLabelText('Mercredi fin 1')).toHaveValue('23:59');
  });

  it('copie un jour vers un autre, vers tous, ou annule', async () => {
    const { onSave, save } = setup({ overrides: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Copier' }));
    const copyBar = screen.getByText(/Copier\s+Lundi vers/).parentElement!;
    fireEvent.click(within(copyBar).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByText(/Copier\s+Lundi vers/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Copier' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mer' }));
    expect(screen.getByLabelText('Mercredi début 1')).toHaveValue('09:00');

    fireEvent.click(screen.getAllByRole('button', { name: 'Copier' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Tous' }));
    expect(screen.getByLabelText('Dimanche fin 1')).toHaveValue('12:00');

    save();
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ rules: [{ days: [0, 1, 2, 3, 4, 5, 6], start: '09:00', end: '12:00' }] })),
    );
  });

  it('gère les exceptions de dates : ajout, plages, indisponible, suppression', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-20T10:00:00Z'));
    const { onSave, save } = setup();

    const overridesSection = screen.getByRole('heading', { name: 'Exceptions de dates' }).closest('section')!;
    fireEvent.click(within(overridesSection).getByRole('button', { name: 'Ajouter' }));
    vi.useRealTimers();
    const dates = screen.getAllByLabelText('Date d’exception');
    expect(dates.map((d) => (d as HTMLInputElement).value)).toEqual(['2026-12-20', '2026-12-25']);

    fireEvent.click(screen.getAllByRole('button', { name: 'Ajouter une plage' })[0]!);
    const [start, end] = within(overridesSection).getAllByDisplayValue(/^\d\d:\d\d$/) as HTMLInputElement[];
    expect([start!.value, end!.value]).toEqual(['09:00', '12:00']);
    fireEvent.change(start!, { target: { value: '10:00' } });
    fireEvent.change(end!, { target: { value: '11:30' } });

    fireEvent.click(screen.getAllByRole('button', { name: 'Ajouter une plage' })[0]!);
    fireEvent.click(screen.getAllByRole('button', { name: 'Supprimer la plage' })[1]!);

    fireEvent.change(dates[1]!, { target: { value: '2026-12-31' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Ajouter une plage' })[1]!);
    fireEvent.click(screen.getAllByRole('button', { name: 'Marquer indisponible' })[1]!);

    save();
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          overrides: [
            { date: '2026-12-20', ranges: [{ start: '10:00', end: '11:30' }] },
            { date: '2026-12-31', ranges: [] },
          ],
        }),
      ),
    );

    fireEvent.click(screen.getAllByRole('button', { name: 'Supprimer l’exception' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer l’exception' }));
    expect(screen.getByText('Aucune exception')).toBeInTheDocument();
  });

  it('refuse un nom vide, un créneau inversé ou une plage d’exception invalide', async () => {
    const { onSave, save } = setup({
      overrides: [{ date: '2026-12-24', ranges: [{ start: '14:00', end: '13:00' }] }],
    });

    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: '   ' } });
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent('Le nom du planning est obligatoire.');

    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Semaine' } });
    fireEvent.change(screen.getByLabelText('Lundi fin 1'), { target: { value: '08:00' } });
    save();
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Chaque créneau doit avoir une fin après le début.'));

    fireEvent.change(screen.getByLabelText('Lundi fin 1'), { target: { value: '12:00' } });
    save();
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Override 2026-12-24 : plage invalide (14:00–13:00).'));
    expect(onSave).not.toHaveBeenCalled();
  });

  it('revient à la liste par les deux boutons', () => {
    const { onCancel } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Retour à la liste' }));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});
