/**
 * Inscription : validation, erreur API, préremplissage OAuth, champs optionnels.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { push, addSuccess, searchParamsGet, searchParams } = vi.hoisted(() => {
  const searchParamsGet = vi.fn((_key: string) => null as string | null);
  return {
    push: vi.fn(),
    addSuccess: vi.fn(),
    searchParamsGet,
    searchParams: { get: searchParamsGet },
  };
});

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => searchParams,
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
    <input
      aria-label="Téléphone"
      value={value}
      onChange={e => onChange(e.target.value)}
    />
  ),
}));

import { RegisterForm } from '@/components/features/auth/RegisterForm';

const fetchMock = vi.mocked(global.fetch);

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

async function fillRequired() {
  fireEvent.change(document.getElementById('register-form-first-name')!, {
    target: { value: 'Awa' },
  });
  fireEvent.change(document.getElementById('register-form-last-name')!, {
    target: { value: 'Diop' },
  });
  fireEvent.change(document.getElementById('register-form-email')!, {
    target: { value: 'awa@example.com' },
  });
  fireEvent.click(
    screen.getByLabelText(/Accepter les conditions générales/i),
  );
  await waitFor(() =>
    expect(screen.getByRole('button', { name: /Créer mon compte/ })).not.toBeDisabled(),
  );
}

describe('RegisterForm', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    push.mockReset();
    addSuccess.mockReset();
    searchParamsGet.mockReturnValue(null);
  });

  it('garde le bouton désactivé tant que les champs obligatoires manquent', () => {
    render(<RegisterForm />);
    expect(screen.getByRole('button', { name: /Créer mon compte/ })).toBeDisabled();
  });

  it('crée le compte puis affiche le succès', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    render(<RegisterForm />);
    await fillRequired();
    fireEvent.click(screen.getByRole('button', { name: /Créer mon compte/ }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/auth/register');
    await waitFor(() =>
      expect(screen.getByText(/Compte créé avec succès/)).toBeInTheDocument(),
    );
    expect(addSuccess).toHaveBeenCalled();
  });

  it('affiche l’erreur API', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(400, { error: 'Email déjà utilisé' }),
    );
    render(<RegisterForm />);
    await fillRequired();
    fireEvent.click(screen.getByRole('button', { name: /Créer mon compte/ }));
    await waitFor(() =>
      expect(screen.getByText('Email déjà utilisé')).toBeInTheDocument(),
    );
  });

  it('préremplit prénom/nom/email depuis les query OAuth', async () => {
    searchParamsGet.mockImplementation((key: string) => {
      if (key === 'email') return 'oauth@example.com';
      if (key === 'name') return 'Fatou Ndiaye';
      if (key === 'oauth') return 'google';
      if (key === 'providerAccountId') return 'acc-1';
      return null;
    });
    render(<RegisterForm />);
    await waitFor(() =>
      expect(document.getElementById('register-form-email')).toHaveValue(
        'oauth@example.com',
      ),
    );
    expect(document.getElementById('register-form-first-name')).toHaveValue('Fatou');
    expect(document.getElementById('register-form-last-name')).toHaveValue('Ndiaye');
  });

  it('révèle les champs optionnels', () => {
    render(<RegisterForm />);
    fireEvent.click(
      screen.getByRole('button', { name: /informations optionnelles/i }),
    );
    expect(document.getElementById('register-form-date-of-birth')).toBeTruthy();
    expect(screen.getByLabelText('Téléphone')).toBeInTheDocument();
  });
});
