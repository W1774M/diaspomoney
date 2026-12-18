/**
 * Bandeau d’impersonation : absent, affiché, sortie, timer d’expiration.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { useSessionMock, update } = vi.hoisted(() => ({
  useSessionMock: vi.fn(),
  update: vi.fn(),
}));

vi.mock('next-auth/react', () => ({
  useSession: () => useSessionMock(),
}));

import { ImpersonationBanner } from '@/components/support/ImpersonationBanner';

describe('ImpersonationBanner', () => {
  const assign = vi.fn();
  const reload = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    update.mockReset();
    update.mockResolvedValue(undefined);
    assign.mockReset();
    reload.mockReset();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, assign, reload },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('ne rend rien hors consultation', () => {
    useSessionMock.mockReturnValue({ data: null, update });
    const { container } = render(<ImpersonationBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it('affiche le bandeau et quitte la consultation', async () => {
    const expiresAt = Date.now() + 60_000;
    useSessionMock.mockReturnValue({
      data: {
        impersonation: {
          targetId: 'user/42',
          targetName: 'Awa Diop',
          adminName: 'Support',
          reason: 'Ticket #9',
          expiresAt,
        },
      },
      update,
    });
    render(<ImpersonationBanner />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByText(/Consultation du compte de Awa Diop/)).toBeInTheDocument();
    expect(screen.getByText(/Ticket #9/)).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Quitter la consultation' }));
    });
    expect(update).toHaveBeenCalledWith({ endImpersonation: true });
    expect(assign).toHaveBeenCalledWith('/dashboard/users/user%2F42');
    expect(screen.getByRole('button', { name: 'Sortie…' })).toBeDisabled();
  });

  it('recharge automatiquement à l’échéance et nettoie le timer', () => {
    const expiresAt = Date.now() + 500;
    useSessionMock.mockReturnValue({
      data: {
        impersonation: {
          targetId: 'u1',
          targetName: 'Cible',
          adminName: 'Admin',
          reason: 'contrôle',
          expiresAt,
        },
      },
      update,
    });
    const { unmount } = render(<ImpersonationBanner />);
    act(() => {
      vi.advanceTimersByTime(1600);
    });
    expect(reload).toHaveBeenCalled();

    reload.mockReset();
    useSessionMock.mockReturnValue({
      data: {
        impersonation: {
          targetId: 'u2',
          targetName: 'Autre',
          adminName: 'Admin',
          reason: 'x',
          expiresAt: Date.now() + 10_000,
        },
      },
      update,
    });
    const second = render(<ImpersonationBanner />);
    unmount();
    second.unmount();
    act(() => {
      vi.advanceTimersByTime(20_000);
    });
    expect(reload).not.toHaveBeenCalled();
  });

  it('ne fait rien si leave est appelé sans info (session déjà vide)', () => {
    useSessionMock.mockReturnValue({ data: {}, update });
    const { container } = render(<ImpersonationBanner />);
    expect(container).toBeEmptyDOMElement();
  });
});
