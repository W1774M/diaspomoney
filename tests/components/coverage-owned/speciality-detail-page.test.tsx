/**
 * Détail d'une spécialité : session, chargement, erreur et suppression.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
  deleteSpeciality: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/dashboard/specialities/sp-1',
  useSearchParams: () => nav.searchParams,
  useParams: () => nav.params,
}));

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

vi.mock('@/hooks', () => ({
  useAuth: () => ({ isAuthenticated: session.isAuthenticated, isLoading: session.isLoading }),
}));

vi.mock('@/hooks/specialities/useSpeciality', () => ({
  useSpeciality: () => api,
}));

import SpecialityDetailPage from '@/app/dashboard/specialities/[id]/page';

const cardio = {
  _id: 'sp-1',
  name: 'Cardiologie',
  description: 'Cœur et vaisseaux',
  group: 'sante',
  isActive: true,
  createdAt: new Date(2026, 0, 15, 14, 30),
  updatedAt: new Date(2026, 2, 2, 9, 5),
};

describe('Page de détail d une spécialité', () => {
  beforeEach(() => {
    session.isAuthenticated = true;
    session.isLoading = false;
    api.speciality = null;
    api.loading = false;
    api.error = null;
    api.fetchSpeciality.mockReset();
    api.deleteSpeciality.mockReset().mockResolvedValue(undefined);
    nav.router.push.mockReset();
    nav.params.id = 'sp-1';
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    vi.mocked(window.confirm).mockRestore();
  });

  it('affiche le chargement de session ou de la fiche', () => {
    session.isLoading = true;
    const vue = render(<SpecialityDetailPage />);
    expect(screen.getByText('Chargement de la spécialité...')).toBeInTheDocument();
    expect(nav.router.push).not.toHaveBeenCalled();
    vue.unmount();

    session.isLoading = false;
    api.loading = true;
    render(<SpecialityDetailPage />);
    expect(screen.getByText('Chargement de la spécialité...')).toBeInTheDocument();
  });

  it('redirige un visiteur et affiche l erreur ou l absence de fiche', async () => {
    session.isAuthenticated = false;
    const vue = render(<SpecialityDetailPage />);
    expect(screen.getByText('Spécialité non trouvée')).toBeInTheDocument();
    expect(screen.getByText("La spécialité que vous recherchez n'existe pas.")).toBeInTheDocument();
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/login'));
    expect(api.fetchSpeciality).not.toHaveBeenCalled();
    vue.unmount();

    session.isAuthenticated = true;
    api.error = 'Introuvable côté serveur';
    render(<SpecialityDetailPage />);
    expect(screen.getAllByText('Introuvable côté serveur').length).toBeGreaterThan(0);
    await waitFor(() => expect(api.fetchSpeciality).toHaveBeenCalledWith('sp-1'));
  });

  it('affiche une fiche active et une fiche inactive', async () => {
    api.speciality = cardio;
    const vue = render(<SpecialityDetailPage />);
    expect(await screen.findByRole('heading', { name: 'Cardiologie' })).toBeInTheDocument();
    expect(screen.getByText('Cœur et vaisseaux')).toBeInTheDocument();
    expect(screen.getByText('Actif')).toBeInTheDocument();
    expect(screen.getByText('sante')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Modifier/ })[0]).toHaveAttribute('href', '/dashboard/specialities/sp-1/edit');
    vue.unmount();

    api.speciality = { ...cardio, description: '', group: '', isActive: false };
    render(<SpecialityDetailPage />);
    expect(screen.getByText('Inactif')).toBeInTheDocument();
    expect(screen.getByText('N/A')).toBeInTheDocument();
    expect(screen.queryByText('Cœur et vaisseaux')).not.toBeInTheDocument();
  });

  it('supprime après confirmation et ignore un refus', async () => {
    api.speciality = cardio;
    render(<SpecialityDetailPage />);
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    fireEvent.click(screen.getAllByRole('button', { name: /Supprimer/ })[0]!);
    expect(api.deleteSpeciality).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole('button', { name: /Supprimer/ })[1]!);
    await waitFor(() => expect(api.deleteSpeciality).toHaveBeenCalledWith('sp-1'));
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/dashboard/specialities'));
  });
});
