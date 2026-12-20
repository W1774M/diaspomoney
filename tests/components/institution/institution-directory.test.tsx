import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ROLES } from '@/lib/constants';
import { INSTITUTION_SECTIONS } from '@/lib/institution/sections';

const nav = vi.hoisted(() => ({
  notFound: vi.fn(),
}));

const authState = vi.hoisted(() => ({
  user: {
    id: 'u1',
    roles: ['PROVIDER'] as string[],
    name: 'Clinique',
    providerInfo: { type: 'INSTITUTION' as string, category: 'HEALTH' as string | undefined },
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => '/dashboard/institution/doctors',
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    nav.notFound();
    throw new Error('notFound');
  },
}));

vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => ({
    user: authState.user,
    isAuthenticated: true,
    isLoading: false,
    signOut: vi.fn(),
    isSigningOut: false,
  }),
}));

import InstitutionSectionPage from '@/app/dashboard/institution/[section]/page';
import { InstitutionDirectory } from '@/components/institution/InstitutionDirectory';
import { InstitutionSectionScreen } from '@/components/institution/InstitutionSectionScreen';

beforeEach(() => {
  nav.notFound.mockClear();
  authState.user = {
    id: 'u1',
    roles: [ROLES.PROVIDER],
    name: 'Clinique',
    providerInfo: { type: 'INSTITUTION', category: 'HEALTH' },
  };
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ entries: [] }), { status: 200 })));
});

describe('InstitutionDirectory', () => {
  beforeEach(() => {
    const stored: { id: string; name: string; note?: string; createdAt: string }[] = [
      { id: 'entree-1', name: 'Awa Diallo', note: 'Cardiologie', createdAt: '2026-01-01T00:00:00.000Z' },
    ];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        const entry = {
          id: 'entree-2',
          name: String(body.name).trim(),
          ...(body.note ? { note: body.note } : {}),
          createdAt: '2026-01-02T00:00:00.000Z',
        };
        stored.push(entry);
        return new Response(JSON.stringify({ entry }), { status: 200 });
      }
      if (init?.method === 'DELETE') {
        return new Response(JSON.stringify({ deleted: true }), { status: 200 });
      }
      if (url.includes('section=doctors')) {
        return new Response(JSON.stringify({ entries: stored }), { status: 200 });
      }
      return new Response(JSON.stringify({ entries: [] }), { status: 200 });
    }));
  });

  it('affiche le titre et l’état vide', async () => {
    const section = INSTITUTION_SECTIONS['teachers'];
    expect(section).toBeDefined();
    render(<InstitutionDirectory section={section!} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Mes professeurs' })).toBeInTheDocument();
    // Ne pas cibler role=status seul : le chargement partage ce rôle (« Chargement… »).
    expect(await screen.findByText('Aucun professeur enregistré.')).toBeInTheDocument();
  });

  it('affiche une personne enregistrée et permet d’en ajouter', async () => {
    const section = INSTITUTION_SECTIONS['doctors'];
    expect(section).toBeDefined();
    render(<InstitutionDirectory section={section!} />);
    expect(await screen.findByText('Awa Diallo')).toBeInTheDocument();
    expect(screen.getByText('Cardiologie')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Jean Martin' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(await screen.findByText('Jean Martin')).toBeInTheDocument();
  });
});

describe('InstitutionSectionScreen', () => {
  it('affiche l’écran pour l’établissement de la bonne catégorie', () => {
    const section = INSTITUTION_SECTIONS['doctors'];
    expect(section).toBeDefined();
    render(<InstitutionSectionScreen section={section!} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Mes médecins' })).toBeInTheDocument();
  });

  it('répond introuvable si la liste n’est pas celle de la catégorie', () => {
    authState.user.providerInfo = { type: 'INSTITUTION', category: 'BTP' };
    const section = INSTITUTION_SECTIONS['doctors'];
    expect(section).toBeDefined();
    expect(() => render(<InstitutionSectionScreen section={section!} />)).toThrow('notFound');
    expect(nav.notFound).toHaveBeenCalled();
  });

  it('répond introuvable pour un prestataire indépendant', () => {
    authState.user.providerInfo = { type: 'INDIVIDUAL', category: 'HEALTH' };
    const section = INSTITUTION_SECTIONS['doctors'];
    expect(section).toBeDefined();
    expect(() => render(<InstitutionSectionScreen section={section!} />)).toThrow('notFound');
    expect(nav.notFound).toHaveBeenCalled();
  });
});

describe('InstitutionSectionPage', () => {
  it('rend l’écran du segment', async () => {
    authState.user.providerInfo = { type: 'INSTITUTION', category: 'EDUCATION' };
    const ui = await InstitutionSectionPage({ params: Promise.resolve({ section: 'classes' }) });
    render(ui);
    expect(screen.getByRole('heading', { level: 1, name: 'Mes classes' })).toBeInTheDocument();
    expect(nav.notFound).not.toHaveBeenCalled();
  });

  it('répond introuvable pour un segment hors menu', async () => {
    await expect(
      InstitutionSectionPage({ params: Promise.resolve({ section: 'inconnu' }) }),
    ).rejects.toThrow('notFound');
    expect(nav.notFound).toHaveBeenCalled();
  });
});
