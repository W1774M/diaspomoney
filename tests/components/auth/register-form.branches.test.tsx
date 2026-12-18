/**
 * Inscription : OAuth partiel, champs optionnels, erreur sans message, redirection.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { push, addSuccess, nav } = vi.hoisted(() => ({
  push: vi.fn(),
  addSuccess: vi.fn(),
  nav: {
    params: null as null | { get: (key: string) => string | null },
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => nav.params,
}));
vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => ({ addSuccess, addError: vi.fn() }),
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('react-international-phone', () => ({
  PhoneInput: ({
    value,
    onChange,
  }: {
    value: string;
    onChange: (v: string) => void;
  }) => (
    <input aria-label="Téléphone" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import { RegisterForm } from '@/components/features/auth/RegisterForm';

const fetchMock = vi.mocked(global.fetch);

function params(values: Record<string, string>) {
  return {
    get: (key: string) => values[key] ?? null,
  };
}

async function fillRequired() {
  fireEvent.change(document.getElementById('register-form-first-name')!, {
    target: { value: 'Awa' },
  });
  fireEvent.change(document.getElementById('register-form-last-name')!, {
    target: { value: 'Diallo' },
  });
  fireEvent.change(document.getElementById('register-form-email')!, {
    target: { value: 'awa@example.com' },
  });
  fireEvent.click(screen.getByRole('checkbox', { name: /conditions générales/i }));
}

describe('RegisterForm — branches restantes', () => {
  beforeEach(() => {
    push.mockReset();
    addSuccess.mockReset();
    fetchMock.mockReset();
    nav.params = null;
  });

  it('ignore des paramètres absents puis ne réécrit pas un OAuth déjà appliqué', async () => {
    const { rerender } = render(<RegisterForm />);
    expect(document.getElementById('register-form-email')).toHaveValue('');

    nav.params = params({ email: 'oauth@example.com' });
    rerender(<RegisterForm />);
    await waitFor(() =>
      expect(document.getElementById('register-form-email')).toHaveValue('oauth@example.com'),
    );
    expect(document.getElementById('register-form-first-name')).toHaveValue('');

    nav.params = params({ name: 'Bo Ndiaye' });
    rerender(<RegisterForm />);
    await waitFor(() =>
      expect(document.getElementById('register-form-first-name')).toHaveValue('Bo'),
    );
    expect(document.getElementById('register-form-last-name')).toHaveValue('Ndiaye');

    nav.params = params({ name: ' ' });
    rerender(<RegisterForm />);
    await waitFor(() => expect(document.getElementById('register-form-first-name')).toHaveValue(''));

    const stable = params({ email: 'stable@example.com', name: 'Awa Diallo' });
    nav.params = stable;
    rerender(<RegisterForm />);
    await waitFor(() =>
      expect(document.getElementById('register-form-email')).toHaveValue('stable@example.com'),
    );
    nav.params = params({ email: 'stable@example.com', name: 'Awa Diallo' });
    rerender(<RegisterForm />);
    expect(document.getElementById('register-form-last-name')).toHaveValue('Diallo');
  });

  it('refuse un envoi vide, saisit les options, puis signale le réseau ou une erreur vide', async () => {
    nav.params = params({});
    render(<RegisterForm />);
    expect(screen.getByRole('button', { name: /Créer mon compte/ })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /informations optionnelles/i }));
    fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '+33600000000' } });
    fireEvent.change(document.getElementById('register-form-date-of-birth')!, {
      target: { value: '1990-01-02' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: /informations marketing/i }));

    await fillRequired();
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(screen.getByRole('button', { name: /Créer mon compte/ }));
    expect(await screen.findByText(/Erreur réseau ou serveur/)).toBeInTheDocument();

    fetchMock.mockResolvedValueOnce({
      ok: false,
      json: async () => ({}),
    } as Response);
    fireEvent.click(screen.getByRole('button', { name: /Créer mon compte/ }));
    expect(await screen.findByText(/Erreur lors de l'inscription/)).toBeInTheDocument();
  });

  it('redirige vers le tableau de bord après la création', async () => {
    vi.useFakeTimers();
    nav.params = params({});
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    } as Response);
    const view = render(<RegisterForm />);
    await fillRequired();
    fireEvent.click(screen.getByRole('button', { name: /Créer mon compte/ }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByText(/Compte créé avec succès/)).toBeInTheDocument();
    view.unmount();

    render(<RegisterForm />);
    await fillRequired();
    fireEvent.click(screen.getByRole('button', { name: /Créer mon compte/ }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(push).toHaveBeenCalledWith('/dashboard');
    vi.useRealTimers();
  });
});
