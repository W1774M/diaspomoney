/**
 * Liste des plannings : vide, singulier/pluriel, défaut, actions.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ScheduleList } from '@/components/availabilities/ScheduleList';
import type { ProviderSchedule } from '@/lib/types/schedule.types';

function schedule(partial: Partial<ProviderSchedule>): ProviderSchedule {
  return {
    id: 's1',
    host: 'p1',
    name: 'Semaine',
    timeZone: 'Africa/Abidjan',
    isDefault: false,
    rules: [{ days: [1, 2], start: '09:00', end: '17:00' }],
    overrides: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...partial,
  };
}

describe('ScheduleList', () => {
  it('affiche l’état vide et déclenche la création', () => {
    const onCreate = vi.fn();
    const { rerender } = render(
      <ScheduleList
        schedules={[]}
        onCreate={onCreate}
        onEdit={vi.fn()}
        onSetDefault={vi.fn()}
        onDelete={vi.fn()}
        creating
      />,
    );
    expect(screen.getByRole('heading', { name: 'Aucun planning' })).toBeInTheDocument();
    expect(screen.getByText('Création…')).toBeInTheDocument();

    rerender(
      <ScheduleList
        schedules={[]}
        onCreate={onCreate}
        onEdit={vi.fn()}
        onSetDefault={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Nouveau planning/ }));
    expect(onCreate).toHaveBeenCalled();
  });

  it('conjugue au singulier et masque les actions du planning par défaut', () => {
    const onEdit = vi.fn();
    const onSetDefault = vi.fn();
    const onDelete = vi.fn();
    render(
      <ScheduleList
        schedules={[schedule({ isDefault: true, name: 'Principal' })]}
        onCreate={vi.fn()}
        onEdit={onEdit}
        onSetDefault={onSetDefault}
        onDelete={onDelete}
      />,
    );
    expect(screen.getByText('1 planning')).toBeInTheDocument();
    expect(screen.getByText('Par défaut')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Définir par défaut' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Supprimer/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Modifier Principal'));
    expect(onEdit).toHaveBeenCalled();
    expect(onSetDefault).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('conjugue au pluriel et expose définir par défaut / supprimer', () => {
    const onCreate = vi.fn();
    const onSetDefault = vi.fn();
    const onDelete = vi.fn();
    const secondary = schedule({ id: 's2', name: 'Week-end', isDefault: false });
    render(
      <ScheduleList
        schedules={[schedule({ isDefault: true }), secondary]}
        onCreate={onCreate}
        onEdit={vi.fn()}
        onSetDefault={onSetDefault}
        onDelete={onDelete}
      />,
    );
    expect(screen.getByText('2 plannings')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Nouveau planning' }));
    expect(onCreate).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Définir par défaut' }));
    expect(onSetDefault).toHaveBeenCalledWith(secondary);
    fireEvent.click(screen.getByLabelText('Supprimer Week-end'));
    expect(onDelete).toHaveBeenCalledWith(secondary);
  });
});
