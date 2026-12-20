/**
 * Header : client, menus connecté/visiteur, mobile et déconnexion.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  user: null as { name?: string } | null,
  signOut: vi.fn(),
  isSigningOut: false,
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    onClick,
    ...rest
  }: {
    href: string;
    children: ReactNode;
    onClick?: () => void;
  }) => (
    <a href={href} onClick={onClick} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('next/image', () => ({
  default: ({ alt }: { alt?: string }) => <img alt={alt || ''} />,
}));

vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => ({
    user: auth.user,
    signOut: auth.signOut,
    isSigningOut: auth.isSigningOut,
  }),
}));

import Header from '@/components/layout/header/header';

describe('Header', () => {
  beforeEach(() => {
    auth.user = null;
    auth.signOut.mockReset();
    auth.isSigningOut = false;
  });

  it('affiche Se connecter côté desktop et mobile pour un visiteur', async () => {
    render(<Header />);
    await waitFor(() => expect(screen.getByRole('link', { name: /Se connecter/ })).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Ouvrir le menu mobile/ }));
    expect(screen.getAllByRole('link', { name: /Se connecter/ }).length).toBeGreaterThanOrEqual(2);
    fireEvent.click(screen.getAllByRole('link', { name: /Transférer un service/ })[1]!);
  });

  it('ouvre le menu compte, se déconnecte, et gère le menu mobile connecté', async () => {
    auth.user = { name: 'Awa' };
    render(<Header />);
    await waitFor(() => expect(screen.getByText('Awa')).toBeInTheDocument());

    fireEvent.click(screen.getByText('Awa').closest('button')!);
    expect(screen.getByRole('link', { name: 'Dashboard' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Paramètres' }));

    fireEvent.click(screen.getByText('Awa').closest('button')!);
    fireEvent.click(screen.getByRole('button', { name: 'Déconnexion' }));
    expect(auth.signOut).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Ouvrir le menu mobile/ }));
    expect(screen.getByRole('link', { name: 'Rendez-vous' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Factures' }));
  });

  it('utilise le libellé Utilisateur et Déconnexion en cours', async () => {
    auth.user = {};
    auth.isSigningOut = true;
    render(<Header />);
    await waitFor(() => expect(screen.getByText('Utilisateur')).toBeInTheDocument());

    fireEvent.click(screen.getByText('Utilisateur').closest('button')!);
    expect(screen.getByRole('button', { name: 'Déconnexion...' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Ouvrir le menu mobile/ }));
    const logoutButtons = screen.getAllByRole('button', { name: 'Déconnexion...' });
    expect(logoutButtons).toHaveLength(2);
    expect(logoutButtons[1]).toBeDisabled();
  });
});

