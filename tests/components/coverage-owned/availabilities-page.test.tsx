/**
 * Disponibilités : chargement, erreurs coss et actions sur les plannings.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const notifications = vi.hoisted(() => ({ addSuccess: vi.fn(), addError: vi.fn() }));

const api = vi.hoisted(() => ({
  schedules: [] as Array<Record<string, unknown>>,
  loading: false,
  error: null as string | null,
  errorCode: null as string | null,
  createSchedule: vi.fn(),
  updateSchedule: vi.fn(),
  deleteSchedule: vi.fn(),
  setAsDefault: vi.fn(),
}));

vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => notifications,
}));

vi.mock('@/hooks/availabilities', () => ({
  useSchedules: () => api,
}));

vi.mock('@/components/availabilities/ScheduleList', () => ({
  ScheduleList: ({
    schedules,
    onCreate,
    onEdit,
    onSetDefault,
    onDelete,
    creating,
  }: {
    schedules: Array<{ id: string; name: string }>;
    onCreate: () => void;
    onEdit: (planning: { id: string; name: string }) => void;
    onSetDefault: (planning: { id: string; name: string }) => void;
    onDelete: (planning: { id: string; name: string }) => void;
    creating?: boolean;
  }) => (
    <div>
      <p>{schedules.length === 0 ? 'Aucun planning' : `${schedules.length} plannings`}</p>
      <button type="button" onClick={onCreate}>{creating ? 'Création…' : 'Créer un planning'}</button>
      {schedules.map(planning => (
        <div key={planning.id}>
          <span>{planning.name}</span>
          <button type="button" onClick={() => onEdit(planning)}>Modifier {planning.name}</button>
          <button type="button" onClick={() => onSetDefault(planning)}>Défaut {planning.name}</button>
          <button type="button" onClick={() => onDelete(planning)}>Supprimer {planning.name}</button>
        </div>
      ))}
    </div>
  ),
}));

vi.mock('@/components/availabilities/ScheduleEditor', () => ({
  ScheduleEditor: ({
    schedule,
    onSave,
    onCancel,
    saving,
  }: {
    schedule: { id: string; name: string };
    onSave: (saisie: { name: string; rules: unknown[] }) => void;
    onCancel: () => void;
    saving?: boolean;
  }) => (
    <div>
      <p>Édition {schedule.name}</p>
      <button type="button" onClick={() => onSave({ name: schedule.name, rules: [{ days: [1], start: '09:00', end: '17:00' }] })}>
        {saving ? 'Sauvegarde…' : 'Enregistrer'}
      </button>
      <button type="button" onClick={onCancel}>Annuler l édition</button>
    </div>
  ),
}));

import AvailabilitiesPageContent from '@/app/dashboard/availabilities/page';

const semaine = {
  id: 'pl-1',
  host: 'hote',
  name: 'Semaine',
  timeZone: 'Europe/Paris',
  isDefault: false,
  rules: [],
  overrides: [],
  createdAt: '2026-01-01',
  updatedAt: '2026-01-02',
};

describe('Page des disponibilités', () => {
  beforeEach(() => {
    api.schedules = [];
    api.loading = false;
    api.error = null;
    api.errorCode = null;
    api.createSchedule.mockReset();
    api.updateSchedule.mockReset();
    api.deleteSchedule.mockReset();
    api.setAsDefault.mockReset();
    notifications.addSuccess.mockReset();
    notifications.addError.mockReset();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    vi.mocked(window.confirm).mockRestore();
  });

  it('affiche le chargement puis une liste déjà présente', () => {
    api.loading = true;
    const vue = render(<AvailabilitiesPageContent />);
    expect(screen.getByText('Chargement des plannings…')).toBeInTheDocument();
    vue.unmount();

    api.schedules = [semaine];
    render(<AvailabilitiesPageContent />);
    expect(screen.getByText('1 plannings')).toBeInTheDocument();
    expect(screen.queryByText('Chargement des plannings…')).not.toBeInTheDocument();
  });

  it('affiche l indisponibilité coss et une erreur générique', () => {
    api.errorCode = 'COSS_NOT_CONFIGURED';
    api.schedules = [semaine];
    const vue = render(<AvailabilitiesPageContent />);
    expect(screen.getByText('Scheduling indisponible')).toBeInTheDocument();
    expect(screen.queryByText('Semaine')).not.toBeInTheDocument();
    vue.unmount();

    api.errorCode = 'GENERIC';
    api.error = 'Délai dépassé';
    api.schedules = [];
    render(<AvailabilitiesPageContent />);
    expect(screen.getByRole('alert')).toHaveTextContent('Délai dépassé');
    expect(screen.getByText('Aucun planning')).toBeInTheDocument();
  });

  it('crée, édite, définit par défaut et supprime un planning', async () => {
    api.schedules = [semaine];
    api.createSchedule.mockResolvedValue({ ...semaine, id: 'pl-2', name: 'Horaires de travail' });
    api.updateSchedule.mockResolvedValue({ ...semaine, name: 'Semaine' });
    api.deleteSchedule.mockResolvedValue(true);
    api.setAsDefault.mockResolvedValue({ ...semaine, isDefault: true });
    render(<AvailabilitiesPageContent />);

    fireEvent.click(screen.getByRole('button', { name: 'Créer un planning' }));
    expect(await screen.findByText('Édition Horaires de travail')).toBeInTheDocument();
    expect(notifications.addSuccess).toHaveBeenCalledWith('Planning créé', 5000);

    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(notifications.addSuccess).toHaveBeenCalledWith('Planning enregistré', 5000));
    expect(screen.getByText('1 plannings')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Modifier Semaine' }));
    expect(screen.getByText('Édition Semaine')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler l édition' }));
    expect(screen.getByText('Semaine')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Défaut Semaine' }));
    await waitFor(() =>
      expect(notifications.addSuccess).toHaveBeenCalledWith('« Semaine » est maintenant le planning par défaut', 5000),
    );

    vi.mocked(window.confirm).mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer Semaine' }));
    expect(api.deleteSchedule).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Supprimer Semaine' }));
    await waitFor(() => expect(api.deleteSchedule).toHaveBeenCalledWith('pl-1'));
    expect(notifications.addSuccess).toHaveBeenCalledWith('Planning supprimé', 5000);
  });

  it('signale les échecs de création, d enregistrement, de défaut et de suppression', async () => {
    api.schedules = [semaine];
    api.createSchedule.mockResolvedValue(null);
    api.updateSchedule.mockResolvedValue(null);
    api.setAsDefault.mockResolvedValue(null);
    api.deleteSchedule.mockResolvedValue(false);
    render(<AvailabilitiesPageContent />);

    fireEvent.click(screen.getByRole('button', { name: 'Créer un planning' }));
    await waitFor(() => expect(notifications.addError).toHaveBeenCalledWith('Impossible de créer le planning', 8000));

    fireEvent.click(screen.getByRole('button', { name: 'Modifier Semaine' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(notifications.addError).toHaveBeenCalledWith('Impossible d’enregistrer le planning', 8000));

    fireEvent.click(screen.getByRole('button', { name: 'Annuler l édition' }));
    fireEvent.click(screen.getByRole('button', { name: 'Défaut Semaine' }));
    await waitFor(() => expect(notifications.addError).toHaveBeenCalledWith('Impossible de définir le planning par défaut', 8000));

    fireEvent.click(screen.getByRole('button', { name: 'Supprimer Semaine' }));
    await waitFor(() =>
      expect(notifications.addError).toHaveBeenCalledWith(
        'Suppression impossible (le planning par défaut ne peut pas être supprimé)',
        8000,
      ),
    );
  });
});
