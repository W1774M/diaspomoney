/**
 * Activation de compte : jeton, mot de passe exigé, succès, erreurs.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { push, searchParamsGet, searchParams } = vi.hoisted(() => {
  const searchParamsGet = vi.fn((_key: string) => null as string | null);
  return { push: vi.fn(), searchParamsGet, searchParams: { get: searchParamsGet } };
});

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => searchParams,
}));
vi.mock('next/image', () => ({
  default: ({ alt }: { alt: string }) => <img alt={alt} />,
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

import ActivateAccountPage from '@/app/activate-account/page';

const fetchMock = vi.mocked(global.fetch);

function json(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

describe('ActivateAccountPage', () => {
  beforeEach(() => {
    push.mockReset();
    fetchMock.mockReset();
    searchParamsGet.mockReset();
    searchParamsGet.mockReturnValue(null);
  });

  it('signale un jeton manquant', async () => {
    render(<ActivateAccountPage />);
    expect(await screen.findByText(/Token d'activation manquant/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('active tout de suite ou reconnaît un compte déjà actif', async () => {
    searchParamsGet.mockImplementation((key: string) =>
      key === 'token' ? 'tok' : key === 'callbackUrl' ? '/payer' : null,
    );
    fetchMock.mockResolvedValueOnce(json(200, { code: 'ALREADY_ACTIVATED' }));
    render(<ActivateAccountPage />);
    expect(await screen.findByText(/Compte activé avec succès/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /dernière transaction/ }));
    expect(push).toHaveBeenCalledWith('/login?callbackUrl=%2Fpayer');
    fireEvent.click(screen.getByRole('button', { name: /Dashboard/ }));
    expect(push).toHaveBeenCalledWith('/login?callbackUrl=/dashboard');
  });

  it('demande un mot de passe puis active, ou affiche les erreurs de saisie et d’API', async () => {
    searchParamsGet.mockImplementation((key: string) => (key === 'token' ? 'tok' : null));
    fetchMock.mockResolvedValueOnce(json(400, { code: 'PASSWORD_REQUIRED' }));
    render(<ActivateAccountPage />);
    expect(await screen.findByText(/Définissez votre mot de passe/)).toBeInTheDocument();
    const form = screen.getByRole('button', { name: 'Activer mon compte' }).closest('form')!;

    fireEvent.submit(form);
    expect(await screen.findByText(/au moins 8 caractères/)).toBeInTheDocument();

    fireEvent.change(document.getElementById('activate-account-password')!, {
      target: { value: 'Secret!123' },
    });
    fireEvent.change(document.getElementById('activate-account-confirm-password')!, {
      target: { value: 'autre' },
    });
    fireEvent.submit(form);
    expect(await screen.findByText(/ne correspondent pas/)).toBeInTheDocument();

    fireEvent.change(document.getElementById('activate-account-confirm-password')!, {
      target: { value: 'Secret!123' },
    });
    fetchMock.mockResolvedValueOnce(json(400, { error: 'Jeton expiré' }));
    fireEvent.submit(form);
    expect(await screen.findByText('Jeton expiré')).toBeInTheDocument();

    fetchMock.mockResolvedValueOnce(json(200, {}));
    fireEvent.submit(form);
    expect(await screen.findByText(/Compte activé avec succès/)).toBeInTheDocument();
  });

  it('affiche une erreur réseau à l’ouverture et à la soumission', async () => {
    searchParamsGet.mockImplementation((key: string) => (key === 'token' ? 'tok' : null));
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    render(<ActivateAccountPage />);
    expect(await screen.findByText(/Erreur réseau ou serveur/)).toBeInTheDocument();

    fetchMock.mockResolvedValueOnce(json(400, { code: 'PASSWORD_REQUIRED' }));
    searchParamsGet.mockImplementation((key: string) => (key === 'token' ? 'tok-2' : null));
    render(<ActivateAccountPage />);
    await screen.findByLabelText(/Mot de passe/);
    fireEvent.change(document.getElementById('activate-account-password')!, {
      target: { value: 'Secret!123' },
    });
    fireEvent.change(document.getElementById('activate-account-confirm-password')!, {
      target: { value: 'Secret!123' },
    });
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(screen.getByRole('button', { name: 'Activer mon compte' }));
    expect(await screen.findByText(/Erreur réseau ou serveur/)).toBeInTheDocument();
  });
});
