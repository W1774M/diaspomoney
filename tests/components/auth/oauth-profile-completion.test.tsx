/**
 * Complétion de profil OAuth : pays/ville, envoi, skip, erreurs.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { addSuccess, addError } = vi.hoisted(() => ({
  addSuccess: vi.fn(),
  addError: vi.fn(),
}));

vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => ({ addSuccess, addError }),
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

import { OAuthProfileCompletion } from '@/components/features/auth/OAuthProfileCompletion';

const fetchMock = vi.mocked(global.fetch);
const user = { firstName: 'Awa', lastName: 'Diop', email: 'awa@example.com' };

function jsonResponse(status: number, body: unknown = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('OAuthProfileCompletion', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    addSuccess.mockReset();
    addError.mockReset();
  });

  it('salue l’utilisateur et permet de passer', () => {
    const onComplete = vi.fn();
    render(<OAuthProfileCompletion user={user} onComplete={onComplete} />);
    expect(screen.getByText(/Bienvenue Awa/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Plus tard/ }));
    expect(addSuccess).toHaveBeenCalledWith(
      expect.stringMatching(/compléter votre profil plus tard/),
    );
    expect(onComplete).toHaveBeenCalled();
  });

  it('montre les villes quand un pays cible listé est choisi', () => {
    render(<OAuthProfileCompletion user={user} onComplete={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Pays cible/), {
      target: { value: 'Sénégal' },
    });
    expect(screen.getByLabelText(/Ville cible/)).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Dakar' })).toBeInTheDocument();
  });

  it('complète le profil avec succès', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200));
    const onComplete = vi.fn();
    render(<OAuthProfileCompletion user={user} onComplete={onComplete} />);

    fireEvent.change(screen.getByLabelText(/Pays de résidence/), {
      target: { value: 'France' },
    });
    fireEvent.change(screen.getByLabelText(/Pays cible/), {
      target: { value: 'Sénégal' },
    });
    fireEvent.change(screen.getByLabelText(/Ville cible/), {
      target: { value: 'Dakar' },
    });
    fireEvent.change(screen.getByLabelText(/Budget mensuel/), {
      target: { value: '500-1000' },
    });
    fireEvent.change(screen.getByLabelText('Téléphone'), {
      target: { value: '+33600000000' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Compléter le profil/ }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/auth/complete-profile',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"targetCity":"Dakar"'),
        }),
      ),
    );
    await waitFor(() => expect(addSuccess).toHaveBeenCalled());
    expect(onComplete).toHaveBeenCalled();
  });

  it('signale l’échec API', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(500));
    render(<OAuthProfileCompletion user={user} onComplete={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Compléter le profil/ }));
    await waitFor(() =>
      expect(addError).toHaveBeenCalledWith(
        expect.stringMatching(/mise à jour du profil/),
      ),
    );
  });
});
