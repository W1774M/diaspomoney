/**
 * Sécurité : branches OAuth restantes, submit, et états de sauvegarde.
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

describe('SecuritySettings — branches restantes', () => {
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

  it('soumet le formulaire, bascule les mots de passe et affiche la sauvegarde', () => {
    mockUseAuth.mockReturnValue({
      user: { password: 'hashed', oauth: {} },
    });
    const onSave = vi.fn();
    const setData = vi.fn();
    const { container, rerender } = render(
      <SecuritySettings data={data} setData={setData} onSave={onSave} saving={false} />,
    );

    fireEvent.submit(container.querySelector('form')!);
    expect(onSave).toHaveBeenCalled();

    const toggles = screen.getAllByRole('button').filter(b => b.getAttribute('type') === 'button');
    fireEvent.click(toggles[1]!);
    fireEvent.click(toggles[2]!);
    expect((screen.getByLabelText(/Nouveau mot de passe/) as HTMLInputElement).type).toBe('text');
    expect((screen.getByLabelText(/Confirmer le nouveau mot de passe/) as HTMLInputElement).type).toBe(
      'text',
    );

    fireEvent.change(screen.getByLabelText(/Nouveau mot de passe/), {
      target: { value: 'new' },
    });
    fireEvent.change(screen.getByLabelText(/Confirmer le nouveau mot de passe/), {
      target: { value: 'new' },
    });
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ newPassword: 'new' }));
    expect(setData).toHaveBeenCalledWith(expect.objectContaining({ confirmPassword: 'new' }));

    rerender(<SecuritySettings data={data} setData={setData} onSave={onSave} saving />);
    expect(screen.getByRole('button', { name: /Sauvegarde/ })).toBeDisabled();
  });

  it('signale l’échec de liaison OAuth et l’absence de moyen d’auth', async () => {
    mockUseAuth.mockReturnValue({
      user: { password: '', oauth: {} },
    });
    signIn.mockRejectedValueOnce(new Error('oauth'));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<SecuritySettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />);

    expect(screen.getByText(/Aucun moyen d'authentification/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /^Lier$/ })[0]!);
    await waitFor(() => expect(notifier.addError).toHaveBeenCalled());
    errorSpy.mockRestore();
  });

  it('dissocie Facebook malgré une erreur réseau ou sans message serveur', async () => {
    mockUseAuth.mockReturnValue({
      user: {
        password: 'hashed',
        oauth: { facebook: { linked: true }, google: { linked: false } },
      },
    });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    confirmer.mockResolvedValueOnce(true);
    fetchMock.mockRejectedValueOnce(new Error('réseau'));
    const { rerender } = render(
      <SecuritySettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Dissocier/ }));
    await waitFor(() => expect(notifier.addError).toHaveBeenCalled());

    notifier.addError.mockClear();
    confirmer.mockResolvedValueOnce(true);
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({}),
    } as Response);
    rerender(<SecuritySettings data={data} setData={vi.fn()} onSave={vi.fn()} saving={false} />);
    fireEvent.click(screen.getByRole('button', { name: /Dissocier/ }));
    await waitFor(() => expect(notifier.addError).toHaveBeenCalled());
    errorSpy.mockRestore();
  });
});
