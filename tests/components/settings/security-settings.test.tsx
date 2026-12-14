/**
 * Sécurité : mot de passe, 2FA, liaison / dissociation OAuth.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockUseAuth, confirmer, notifier, signIn } = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
  confirmer: vi.fn(),
  notifier: { addWarning: vi.fn(), addError: vi.fn(), addSuccess: vi.fn() },
  signIn: vi.fn(),
}));

vi.mock('@/hooks/auth/useAuth', () => ({ useAuth: () => mockUseAuth() }));
vi.mock('@/components/ui/ConfirmProvider', () => ({ useConfirm: () => confirmer }));
vi.mock('@/components/ui/Notification', () => ({ useNotificationManager: () => notifier }));
vi.mock('next-auth/react', () => ({ signIn: (...args: unknown[]) => signIn(...args) }));

import SecuritySettings from '@/components/settings/SecuritySettings';

const fetchMock = vi.mocked(global.fetch);

const data = {
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
  twoFactorEnabled: false,
};

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('SecuritySettings', () => {
  const reloadSpy = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    confirmer.mockReset();
    notifier.addWarning.mockReset();
    notifier.addError.mockReset();
    notifier.addSuccess.mockReset();
    signIn.mockReset();
    reloadSpy.mockReset();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload: reloadSpy },
    });
  });

  it('affiche le chargement sans utilisateur', () => {
    mockUseAuth.mockReturnValue({ user: null });
    render(<SecuritySettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />);
    expect(screen.getByText(/Chargement des paramètres de sécurité/)).toBeInTheDocument();
  });

  it('modifie les mots de passe, bascule la visibilité et la 2FA, puis sauvegarde', () => {
    mockUseAuth.mockReturnValue({
      user: { password: 'hashed', oauth: {} },
    });
    const setData = vi.fn();
    const onSave = vi.fn();
    render(<SecuritySettings data={data} setData={setData} onSave={onSave} saving={false} />);

    const current = screen.getByLabelText(/Mot de passe actuel/) as HTMLInputElement;
    expect(current.type).toBe('password');
    fireEvent.change(current, { target: { value: 'old' } });
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ currentPassword: 'old' }));

    const toggleButtons = screen.getAllByRole('button').filter(b => b.getAttribute('type') === 'button');
    fireEvent.click(toggleButtons.at(0)!);
    expect((screen.getByLabelText(/Mot de passe actuel/) as HTMLInputElement).type).toBe('text');

    fireEvent.click(screen.getByTitle(/Authentification à deux facteurs/));
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ twoFactorEnabled: true }));

    fireEvent.click(screen.getByRole('button', { name: /Sauvegarder/ }));
    expect(onSave).toHaveBeenCalled();
    expect(screen.getByText('Mot de passe')).toBeInTheDocument();
  });

  it('lie un compte Google via signIn', async () => {
    mockUseAuth.mockReturnValue({ user: { password: 'x', oauth: {} } });
    signIn.mockResolvedValueOnce(undefined);
    render(<SecuritySettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />);
    fireEvent.click(screen.getAllByRole('button', { name: /^Lier$/ }).at(0)!);
    await waitFor(() =>
      expect(signIn).toHaveBeenCalledWith('google', { callbackUrl: '/dashboard/settings' }),
    );
  });

  it('refuse de dissocier le seul moyen d’auth', async () => {
    mockUseAuth.mockReturnValue({
      user: {
        password: '',
        oauth: { google: { linked: true }, facebook: { linked: false } },
      },
    });
    render(<SecuritySettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />);
    fireEvent.click(screen.getByRole('button', { name: /Dissocier/ }));
    await waitFor(() => expect(notifier.addWarning).toHaveBeenCalled());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('annule la dissociation si la confirmation est refusée', async () => {
    mockUseAuth.mockReturnValue({
      user: {
        password: 'hashed',
        oauth: { google: { linked: true } },
      },
    });
    confirmer.mockResolvedValueOnce(false);
    render(<SecuritySettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />);
    fireEvent.click(screen.getByRole('button', { name: /Dissocier/ }));
    await waitFor(() => expect(confirmer).toHaveBeenCalled());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('dissocie un compte OAuth avec succès', async () => {
    mockUseAuth.mockReturnValue({
      user: {
        password: 'hashed',
        oauth: { google: { linked: true } },
      },
    });
    confirmer.mockResolvedValueOnce(true);
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    render(<SecuritySettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />);
    fireEvent.click(screen.getByRole('button', { name: /Dissocier/ }));
    await waitFor(() => expect(notifier.addSuccess).toHaveBeenCalled());
    expect(reloadSpy).toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/users/oauth/unlink',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ provider: 'google' }),
      }),
    );
  });

  it('signale l’échec de dissociation', async () => {
    mockUseAuth.mockReturnValue({
      user: {
        password: 'hashed',
        oauth: { google: { linked: true } },
      },
    });
    confirmer.mockResolvedValueOnce(true);
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { error: 'Impossible' }));
    render(<SecuritySettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />);
    fireEvent.click(screen.getByRole('button', { name: /Dissocier/ }));
    await waitFor(() => expect(notifier.addError).toHaveBeenCalled());
  });
});
