/**
 * Liste des spécialités : chargement, erreur, vide, recherche et suppression.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const notifications = vi.hoisted(() => ({ addError: vi.fn(), addSuccess: vi.fn() }));

const liste = vi.hoisted(() => ({
  specialities: [] as Array<Record<string, unknown>>,
  loading: false,
  error: null as string | null,
  refetch: vi.fn(),
}));

const detail = vi.hoisted(() => ({
  deleteSpeciality: vi.fn(),
}));

vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => notifications,
}));

vi.mock('@/components/auth', () => ({
  AuthorizedRoute: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock('next/link', () => ({
  default: ({ children, href, title }: { children: ReactNode; href: string; title?: string }) => (
    <a href={href} title={title}>{children}</a>
  ),
}));

vi.mock('@/hooks/specialities/useSpecialities', () => ({
  useSpecialities: () => liste,
}));

vi.mock('@/hooks/specialities/useSpeciality', () => ({
  useSpeciality: () => ({ deleteSpeciality: detail.deleteSpeciality }),
}));

import SpecialitiesPage from '@/app/dashboard/specialities/page';

function specialite(partiel: Record<string, unknown>) {
  return {
    _id: 'sp-1',
    name: 'Cardiologie',
    description: 'Cœur',
    group: 'sante',
    isActive: true,
    createdAt: new Date(2026, 0, 15),
    updatedAt: new Date(2026, 2, 2),
    ...partiel,
  };
}

describe('Page des spécialités', () => {
  beforeEach(() => {
    liste.specialities = [];
    liste.loading = false;
    liste.error = null;
    liste.refetch.mockReset().mockResolvedValue(undefined);
    detail.deleteSpeciality.mockReset().mockResolvedValue(undefined);
    notifications.addError.mockReset();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    vi.mocked(window.confirm).mockRestore();
  });

  it('affiche le chargement', () => {
    liste.loading = true;
    render(<SpecialitiesPage />);
    expect(screen.getByText('Chargement des spécialités...')).toBeInTheDocument();
  });

  it('affiche l erreur et relance le chargement', () => {
    liste.error = 'Service indisponible';
    render(<SpecialitiesPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(screen.getByText('Erreur: Service indisponible')).toBeInTheDocument();
    expect(liste.refetch).toHaveBeenCalled();
  });

  it('affiche l état vide et le lien de création', () => {
    render(<SpecialitiesPage />);
    expect(screen.getByText('Aucune spécialité pour le moment')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Créer votre première spécialité/ })).toHaveAttribute(
      'href',
      '/dashboard/specialities/new',
    );
  });

  it('filtre, supprime et signale un échec', async () => {
    liste.specialities = [
      specialite({ _id: 'sp-1', name: 'Cardiologie', group: 'sante' }),
      specialite({ _id: 'sp-2', name: 'Architecture', group: 'immo' }),
      specialite({ _id: 'sp-3', name: 'Soutien scolaire', group: 'edu' }),
      specialite({ _id: 'sp-4', name: 'Navette', group: 'transport' }),
    ];
    render(<SpecialitiesPage />);
    expect(screen.getByText(/4 spécialités trouvées/)).toBeInTheDocument();
    expect(screen.getByText('Cardiologie')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Voir' })[0]).toHaveAttribute('href', '/dashboard/specialities/sp-1');

    fireEvent.change(screen.getByPlaceholderText('Rechercher une spécialité...'), { target: { value: 'nav' } });
    expect(screen.getByText('Navette')).toBeInTheDocument();
    expect(screen.queryByText('Cardiologie')).not.toBeInTheDocument();
    expect(screen.getByText(/1 spécialité trouvée/)).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Rechercher une spécialité...'), { target: { value: '' } });
    fireEvent.change(screen.getByTitle('Type de spécialité'), { target: { value: 'immo' } });
    expect(screen.getByText('Architecture')).toBeInTheDocument();
    expect(screen.queryByText('Cardiologie')).not.toBeInTheDocument();

    fireEvent.change(screen.getByTitle('Type de spécialité'), { target: { value: 'transport' } });
    fireEvent.change(screen.getByPlaceholderText('Rechercher une spécialité...'), { target: { value: 'zzz' } });
    expect(screen.getByText('Aucune spécialité trouvée avec ces critères')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Créer votre première spécialité/ })).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Rechercher une spécialité...'), { target: { value: '' } });
    fireEvent.change(screen.getByTitle('Type de spécialité'), { target: { value: 'ALL' } });
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    fireEvent.click(screen.getAllByTitle('Supprimer')[0]!);
    expect(detail.deleteSpeciality).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByTitle('Supprimer')[0]!);
    await waitFor(() => expect(detail.deleteSpeciality).toHaveBeenCalledWith('sp-1'));
    expect(liste.refetch).toHaveBeenCalled();

    detail.deleteSpeciality.mockRejectedValueOnce(new Error('bloqué'));
    fireEvent.click(screen.getAllByTitle('Supprimer')[1]!);
    await waitFor(() => expect(notifications.addError).toHaveBeenCalledWith('Erreur lors de la suppression de la spécialité'));
  });
});
