/**
 * Création d'utilisateur : repli sur l'e-mail quand le nom de base est absent
 * pour un client qui est aussi prestataire individuel déjà nommé.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { createUser, hookState, addSuccess, addError } = vi.hoisted(() => ({
  createUser: vi.fn(),
  hookState: { loading: false },
  addSuccess: vi.fn(),
  addError: vi.fn(),
}));

vi.mock('@/hooks/users', () => ({
  useCreateUser: () => ({ createUser, loading: hookState.loading }),
}));
vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => ({ addSuccess, addError }),
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('react-international-phone', () => ({
  PhoneInput: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="Téléphone" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import CreateUserModal from '@/components/users/CreateUserModal';

const fetchMock = vi.mocked(global.fetch);

describe('CreateUserModal — branches de nom', () => {
  beforeEach(() => {
    createUser.mockReset();
    addSuccess.mockReset();
    addError.mockReset();
    hookState.loading = false;
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ countries: [{ iso: 'CM', name: 'Cameroun' }] }),
    } as Response);
  });

  it('nomme un client-prestataire par la fiche individuelle puis signale une erreur vide', async () => {
    createUser.mockResolvedValue({ success: false });
    render(<CreateUserModal isOpen onClose={vi.fn()} onSuccess={vi.fn()} />);
    fireEvent.click(screen.getByLabelText('CUSTOMER'));
    fireEvent.click(screen.getByLabelText('PROVIDER'));
    fireEvent.change(document.getElementById('create-user-modal-email')!, {
      target: { value: 'awa@example.com' },
    });
    fireEvent.change(document.getElementById('create-user-modal-individual-first-name')!, {
      target: { value: 'Awa' },
    });
    fireEvent.change(document.getElementById('create-user-modal-individual-last-name')!, {
      target: { value: 'Diallo' },
    });
    fireEvent.change(document.getElementById('create-user-modal-address-street')!, {
      target: { value: 'Rue 1' },
    });
    fireEvent.change(document.getElementById('create-user-modal-address-city')!, {
      target: { value: 'Douala' },
    });
    fireEvent.change(document.getElementById('create-user-modal-address-country')!, {
      target: { value: 'CM' },
    });
    fireEvent.submit(document.getElementById('create-user-form') as HTMLFormElement);
    await waitFor(() => expect(createUser).toHaveBeenCalled());
    const payload = createUser.mock.calls[0]![0];
    expect(payload.firstName).toBe('Awa');
    expect(payload.name).toContain('Awa');
    await waitFor(() =>
      expect(addError).toHaveBeenCalledWith("Erreur lors de la création de l'utilisateur", 8000),
    );
  });
});
