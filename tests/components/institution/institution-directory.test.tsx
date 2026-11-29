import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ROLES } from '@/lib/constants';
import { INSTITUTION_SECTIONS } from '@/lib/institution/sections';

const nav = vi.hoisted(() => ({
  notFound: vi.fn(),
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
    user: { id: 'u1', roles: [ROLES.PROVIDER], name: 'Clinique' },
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
    expect(await screen.findByRole('status')).toHaveTextContent('Aucun professeur enregistré.');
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
  it('affiche l’écran pour un prestataire', () => {
    const section = INSTITUTION_SECTIONS['doctors'];
    expect(section).toBeDefined();
    render(<InstitutionSectionScreen section={section!} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Mes médecins' })).toBeInTheDocument();
  });
});

describe('InstitutionSectionPage', () => {
  it('rend l’écran du segment', async () => {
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
