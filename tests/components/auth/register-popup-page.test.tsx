/**
 * Popup d'inscription : succès, fermeture automatique et détection opener.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const form = vi.hoisted(() => ({
  onSuccess: null as null | (() => void),
}));

vi.mock('@/components/features/auth/SimplifiedRegisterForm', () => ({
  SimplifiedRegisterForm: ({ onSuccess }: { onSuccess?: () => void }) => {
    form.onSuccess = onSuccess ?? null;
    return (
      <button type="button" onClick={() => onSuccess?.()}>
        Valider l'inscription
      </button>
    );
  },
}));

import RegisterPopupPage from '@/app/register-popup/page';

describe('Page register-popup', () => {
  beforeEach(() => {
    form.onSuccess = null;
    vi.useFakeTimers();
    vi.spyOn(window, 'close').mockImplementation(() => undefined);
    Object.defineProperty(window, 'opener', { value: {}, configurable: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'opener', { value: null, configurable: true });
  });

  it('affiche le formulaire puis l’écran de succès et ferme la fenêtre', () => {
    render(<RegisterPopupPage />);
    expect(screen.getByRole('button', { name: "Valider l'inscription" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: "Valider l'inscription" }));
    expect(screen.getByText('Inscription réussie !')).toBeInTheDocument();
    expect(screen.queryByText(/se fermera automatiquement/)).toBeInTheDocument();
    expect(document.querySelector('.animate-spin')).toBeFalsy();

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(document.querySelector('.animate-spin')).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(window.close).toHaveBeenCalled();
  });

  it('monte aussi sans fenêtre parente', () => {
    Object.defineProperty(window, 'opener', { value: null, configurable: true });
    render(<RegisterPopupPage />);
    expect(screen.getByRole('button', { name: "Valider l'inscription" })).toBeInTheDocument();
  });
});
