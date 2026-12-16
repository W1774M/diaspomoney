/**
 * Édition d'une spécialité : chargement, erreurs et enregistrement.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() },
  params: { id: 'sp-1' as string },
  searchParams: new URLSearchParams(),
}));

const session = vi.hoisted(() => ({ isAuthenticated: true, isLoading: false }));

const api = vi.hoisted(() => ({
  speciality: null as Record<string, unknown> | null,
  loading: false,
  error: null as string | null,
  fetchSpeciality: vi.fn(),
  updateSpeciality: vi.fn(),
  saving: false,
  updateError: null as string | null,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/dashboard/specialities/sp-1/edit',
  useSearchParams: () => nav.searchParams,
  useParams: () => nav.params,
}));

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

vi.mock('@/hooks', () => ({
  useAuth: () => ({ isAuthenticated: session.isAuthenticated, isLoading: session.isLoading }),
}));

vi.mock('@/hooks/specialities', () => ({
  useSpeciality: () => ({
    speciality: api.speciality,
    loading: api.loading,
    error: api.error,
    fetchSpeciality: api.fetchSpeciality,
  }),
  useSpecialityEdit: () => ({
    updateSpeciality: api.updateSpeciality,
    loading: api.saving,
    error: api.updateError,
  }),
}));

import EditSpecialityPage from '@/app/dashboard/specialities/[id]/edit/page';

const cardio = {
  _id: 'sp-1',
  name: 'Cardiologie',
  description: 'Cœur et vaisseaux',
  group: 'sante',
  isActive: true,
  createdAt: new Date(2026, 0, 15),
  updatedAt: new Date(2026, 2, 2),
};

describe('Page d édition d une spécialité', () => {
  beforeEach(() => {
    session.isAuthenticated = true;
    session.isLoading = false;
    api.speciality = cardio;
    api.loading = false;
    api.error = null;
    api.saving = false;
    api.updateError = null;
    api.fetchSpeciality.mockReset();
    api.updateSpeciality.mockReset().mockResolvedValue(cardio);
    nav.router.push.mockReset();
    nav.params.id = 'sp-1';
  });

  it('affiche le chargement', () => {
    api.loading = true;
    const vue = render(<EditSpecialityPage />);
    expect(screen.getByText('Chargement de la spécialité...')).toBeInTheDocument();
    vue.unmount();
    api.loading = false;
    session.isLoading = true;
    render(<EditSpecialityPage />);
    expect(screen.getByText('Chargement de la spécialité...')).toBeInTheDocument();
    expect(nav.router.push).not.toHaveBeenCalled();
  });

  it('affiche une erreur de lecture ou de mise à jour', () => {
    api.error = 'Lecture impossible';
    const vue = render(<EditSpecialityPage />);
    expect(screen.getByRole('heading', { name: 'Erreur' })).toBeInTheDocument();
    expect(screen.getByText('Lecture impossible')).toBeInTheDocument();
    vue.unmount();

    api.error = null;
    api.updateError = 'Conflit de nom';
    render(<EditSpecialityPage />);
    expect(screen.getByText('Conflit de nom')).toBeInTheDocument();
  });

  it('affiche une fiche absente et redirige si la session est fermée', async () => {
    api.speciality = null;
    session.isAuthenticated = false;
    render(<EditSpecialityPage />);
    expect(screen.getByText('Spécialité non trouvée')).toBeInTheDocument();
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/login'));
    expect(api.fetchSpeciality).not.toHaveBeenCalled();
  });

  it('modifie le formulaire, ignore un nom vide et enregistre', async () => {
    render(<EditSpecialityPage />);
    await waitFor(() => expect(api.fetchSpeciality).toHaveBeenCalledWith('sp-1'));
    const nom = await screen.findByLabelText(/Nom de la spécialité/);
    expect(nom).toHaveValue('Cardiologie');
    expect(screen.getByText('sp-1')).toBeInTheDocument();

    fireEvent.change(nom, { target: { value: '' } });
    fireEvent.submit(document.querySelector('form')!);
    expect(api.updateSpeciality).not.toHaveBeenCalled();

    fireEvent.change(nom, { target: { value: 'Cardiologie pédiatrique' } });
    fireEvent.change(screen.getByTitle('Type de spécialité'), { target: { value: 'immo' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Nouveau texte' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sauvegarder' }));
    await waitFor(() => expect(api.updateSpeciality).toHaveBeenCalledWith('sp-1', expect.objectContaining({
      name: 'Cardiologie pédiatrique',
      group: 'immo',
      description: 'Nouveau texte',
    })));
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/dashboard/specialities/sp-1'));
  });

  it('reste sur la page si l enregistrement échoue et montre la sauvegarde', async () => {
    api.updateSpeciality.mockRejectedValueOnce(new Error('réseau'));
    const vue = render(<EditSpecialityPage />);
    await screen.findByDisplayValue('Cardiologie');
    fireEvent.click(screen.getByRole('button', { name: 'Sauvegarder' }));
    await waitFor(() => expect(api.updateSpeciality).toHaveBeenCalled());
    expect(nav.router.push).not.toHaveBeenCalled();
    vue.unmount();

    api.saving = true;
    render(<EditSpecialityPage />);
    expect(await screen.findByText('Sauvegarde...')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sauvegarde/ })).toBeDisabled();
  });

  it('n enregistre pas sans identifiant', async () => {
    nav.params.id = '';
    render(<EditSpecialityPage />);
    await screen.findByDisplayValue('Cardiologie');
    fireEvent.submit(document.querySelector('form')!);
    expect(api.updateSpeciality).not.toHaveBeenCalled();
    expect(api.fetchSpeciality).not.toHaveBeenCalled();
  });
});
