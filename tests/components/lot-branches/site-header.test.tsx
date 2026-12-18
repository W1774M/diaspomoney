/**
 * En-tête connecté : menu compte et menu mobile.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  user: null as { name?: string } | null,
  signOut: vi.fn(),
  isSigningOut: false,
}));
const nav = vi.hoisted(() => ({
  search: new URLSearchParams(),
  params: {} as Record<string, string>,
}));

vi.mock('next/link', () => ({
  default: ({ href, children, onClick }: { href: string; children: ReactNode; onClick?: () => void }) => (
    <a href={href} onClick={onClick}>{children}</a>
  ),
}));
vi.mock('next/image', () => ({
  default: ({ alt }: { alt?: string }) => <img alt={alt || ''} />,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => nav.search,
  useParams: () => nav.params,
}));
vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => ({
    user: auth.user,
    signOut: auth.signOut,
    isSigningOut: auth.isSigningOut,
  }),
}));

import Header from '@/components/layout/header/header';

describe('En-tête du site', () => {
  beforeEach(() => {
    auth.user = null;
    auth.isSigningOut = false;
    auth.signOut.mockReset();
  });

  it('propose la connexion puis le menu du compte', () => {
    const view = render(<Header />);
    expect(screen.getByRole('link', { name: 'Se connecter' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Transférer un service' })).toHaveAttribute('href', '/#services');

    auth.user = { name: 'Awa' };
    view.rerender(<Header />);
    expect(screen.queryByRole('link', { name: 'Se connecter' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Awa/ }));
    expect(screen.getByRole('link', { name: 'Dashboard' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }));
    expect(screen.queryByRole('link', { name: 'Paramètres' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Awa/ }));
    fireEvent.click(screen.getByRole('link', { name: 'Paramètres' }));
    fireEvent.click(screen.getByRole('button', { name: /Awa/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Déconnexion' }));
    expect(auth.signOut).toHaveBeenCalled();

    auth.user = {};
    auth.isSigningOut = true;
    view.rerender(<Header />);
    fireEvent.click(screen.getByRole('button', { name: /Utilisateur/ }));
    expect(screen.getByRole('button', { name: 'Déconnexion...' })).toBeDisabled();
  });

  it('ouvre le menu mobile pour un visiteur et pour un compte', () => {
    const view = render(<Header />);
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le menu mobile' }));
    const guestLinks = screen.getAllByRole('link', { name: 'Se connecter' });
    expect(guestLinks.length).toBeGreaterThan(1);
    const transferLinks = screen.getAllByRole('link', { name: 'Transférer un service' });
    fireEvent.click(transferLinks[transferLinks.length - 1]!);
    expect(screen.getAllByRole('link', { name: 'Transférer un service' }).length).toBeGreaterThan(0);

    auth.user = { name: 'Awa' };
    view.rerender(<Header />);
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le menu mobile' }));
    expect(screen.getByRole('link', { name: 'Rendez-vous' })).toHaveAttribute('href', '/dashboard/appointments');
    expect(screen.getByRole('link', { name: 'Factures' })).toHaveAttribute('href', '/dashboard/invoices');
    fireEvent.click(screen.getByRole('link', { name: 'Factures' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le menu mobile' }));
    fireEvent.click(screen.getByRole('button', { name: 'Déconnexion' }));
    expect(auth.signOut).toHaveBeenCalled();
  });
});
