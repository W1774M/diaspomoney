/**
 * Activation : JSON illisible, effet annulé, mot de passe visible, erreur sans message.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { push, search } = vi.hoisted(() => ({
  push: vi.fn(),
  search: { get: vi.fn((_key: string) => null as string | null) },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => search,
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

describe('ActivateAccountPage — branches restantes', () => {
  beforeEach(() => {
    push.mockReset();
    fetchMock.mockReset();
    search.get.mockReset();
    search.get.mockReturnValue(null);
  });

  it('refuse un jeton vide puis un JSON illisible', async () => {
    search.get.mockImplementation((key: string) => (key === 'token' ? '   ' : null));
    const blank = render(<ActivateAccountPage />);
    expect(await screen.findByText(/Token d'activation manquant/)).toBeInTheDocument();
    blank.unmount();

    search.get.mockImplementation((key: string) => (key === 'token' ? 'tok' : key === 'callbackUrl' ? '   ' : null));
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error('pas du json');
      },
    } as unknown as Response);
    render(<ActivateAccountPage />);
    expect(await screen.findByText(/Erreur lors de l'activation du compte/)).toBeInTheDocument();
  });

  it('ignore la réponse et l’échec réseau si la page a été quittée', async () => {
    search.get.mockImplementation((key: string) => (key === 'token' ? 'tok' : null));
    let resolveFetch: (value: Response) => void = () => undefined;
    let rejectFetch: (reason: unknown) => void = () => undefined;
    fetchMock.mockImplementationOnce(
      () => new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );
    const first = render(<ActivateAccountPage />);
    first.unmount();
    await act(async () => {
      resolveFetch(json(200, { code: 'ALREADY_ACTIVATED' }));
    });

    fetchMock.mockImplementationOnce(
      () => new Promise((_resolve, reject) => {
        rejectFetch = reject;
      }),
    );
    const second = render(<ActivateAccountPage />);
    second.unmount();
    await act(async () => {
      rejectFetch(new Error('offline'));
    });
    expect(fetchMock).toHaveBeenCalled();
  });

  it('affiche les mots de passe et une erreur d’API sans message', async () => {
    search.get.mockImplementation((key: string) => (key === 'token' ? 'tok' : null));
    fetchMock.mockResolvedValueOnce(json(400, { code: 'PASSWORD_REQUIRED' }));
    render(<ActivateAccountPage />);
    expect(await screen.findByText(/Définissez votre mot de passe/)).toBeInTheDocument();

    const password = document.getElementById('activate-account-password') as HTMLInputElement;
    const confirm = document.getElementById('activate-account-confirm-password') as HTMLInputElement;
    fireEvent.click(password.parentElement!.querySelector('button')!);
    fireEvent.click(confirm.parentElement!.querySelector('button')!);
    expect(password).toHaveAttribute('type', 'text');
    expect(confirm).toHaveAttribute('type', 'text');
    fireEvent.click(password.parentElement!.querySelector('button')!);
    expect(password).toHaveAttribute('type', 'password');

    fireEvent.change(password, { target: { value: 'Secret!123' } });
    fireEvent.change(confirm, { target: { value: 'Secret!123' } });
    fetchMock.mockResolvedValueOnce(json(400, {}));
    fireEvent.submit(password.closest('form')!);
    expect(await screen.findByText(/Erreur lors de l'activation du compte/)).toBeInTheDocument();
  });
});
