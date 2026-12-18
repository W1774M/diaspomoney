/**
 * Bouton de déconnexion : variantes et confirmation.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  signOut: vi.fn(async () => {}),
  isSigningOut: false,
}));

vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => ({ signOut: auth.signOut, isSigningOut: auth.isSigningOut }),
}));

import { SignOutButton } from '@/components/auth/SignOutButton';

describe('Bouton de déconnexion', () => {
  beforeEach(() => {
    auth.isSigningOut = false;
    auth.signOut.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('demande une confirmation puis se déconnecte', async () => {
    vi.useFakeTimers();
    render(<SignOutButton />);
    const button = screen.getByRole('button', { name: 'Déconnexion' });
    expect(button.className).toContain('w-full');
    expect(button.querySelector('svg')).toBeTruthy();

    fireEvent.click(button);
    expect(screen.getByRole('button', { name: 'Confirmer ?' })).toBeInTheDocument();
    expect(auth.signOut).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole('button', { name: 'Déconnexion' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Déconnexion' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer ?' }));
    expect(auth.signOut).toHaveBeenCalledTimes(1);
  });

  it('affiche l’envoi en cours et les variantes d’habillage', () => {
    auth.isSigningOut = true;
    const { rerender } = render(<SignOutButton>Quitter</SignOutButton>);
    expect(screen.getByRole('button', { name: 'Déconnexion...' })).toBeDisabled();

    auth.isSigningOut = false;
    rerender(<SignOutButton showIcon={false}>Quitter</SignOutButton>);
    const quiet = screen.getByRole('button', { name: 'Quitter' });
    expect(quiet.querySelector('svg')).toBeNull();

    rerender(<SignOutButton variant="header" />);
    expect(screen.getByRole('button').className).toContain('hover:bg-gray-700');
    expect(screen.getByRole('button').querySelector('svg')).toBeTruthy();

    rerender(<SignOutButton variant="mobile" className="extra" />);
    expect(screen.getByRole('button').className).toContain('text-base');
    expect(screen.getByRole('button').className).toContain('extra');

    rerender(<SignOutButton variant={'autre' as 'sidebar'} className="secours" />);
    expect(screen.getByRole('button').className).toBe('transition-colors secours');
  });
});
