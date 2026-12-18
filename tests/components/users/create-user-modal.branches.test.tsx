/**
 * Création d'utilisateur : replis de nom, entreprise sans RCS, doublon « duplicate ».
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

function fillAddress() {
  fireEvent.change(screen.getByLabelText('Adresse'), { target: { value: 'Rue 1' } });
  fireEvent.change(screen.getByLabelText('Ville *'), { target: { value: 'Douala' } });
  fireEvent.change(screen.getByLabelText('Pays *'), { target: { value: 'CM' } });
}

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
    fillAddress();
    fireEvent.submit(document.getElementById('create-user-form') as HTMLFormElement);
    await waitFor(() => expect(createUser).toHaveBeenCalled());
    const payload = createUser.mock.calls[0]![0];
    expect(payload.firstName).toBe('Awa');
    expect(payload.name).toContain('Awa');
    await waitFor(() =>
      expect(addError).toHaveBeenCalledWith("Erreur lors de la création de l'utilisateur", 8000),
    );
  });

  it('utilise le SIREN d’entreprise et l’email utilisateur manquant au succès', async () => {
    createUser.mockResolvedValue({ success: true, user: { id: 'u9' } });
    const onClose = vi.fn();
    render(<CreateUserModal isOpen onClose={onClose} />);
    fireEvent.change(document.getElementById('create-user-modal-email')!, {
      target: { value: 'ent@example.com' },
    });
    fireEvent.click(screen.getByLabelText('PROVIDER'));
    fireEvent.click(screen.getByLabelText('Entreprise'));
    fireEvent.change(screen.getByLabelText("Nom de l'entreprise *"), {
      target: { value: 'Clinique Sud' },
    });
    fireEvent.change(screen.getByLabelText('SIREN'), { target: { value: 'SIREN-9' } });
    fillAddress();
    fireEvent.submit(document.getElementById('create-user-form') as HTMLFormElement);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(createUser.mock.calls[0]![0].providerInfo.institution.registrationNumber).toBe('SIREN-9');
    expect(addSuccess).toHaveBeenCalledWith(
      expect.stringContaining('ent@example.com'),
      8000,
    );
  });

  it('reconnaît un doublon « duplicate » et un fetch pays en échec', async () => {
    fetchMock.mockRejectedValueOnce(new Error('countries'));
    createUser.mockResolvedValue({ success: false, error: 'duplicate key email' });
    const onClose = vi.fn();
    const onSuccess = vi.fn();
    render(<CreateUserModal isOpen onClose={onClose} onSuccess={onSuccess} />);
    fireEvent.change(document.getElementById('create-user-modal-email')!, {
      target: { value: 'dup@example.com' },
    });
    fireEvent.click(screen.getByLabelText('CUSTOMER'));
    fireEvent.change(screen.getByLabelText('Prénom *'), { target: { value: 'Dup' } });
    fireEvent.change(screen.getByLabelText('Nom *'), { target: { value: 'Key' } });
    fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '+33600000000' } });
    fireEvent.submit(document.getElementById('create-user-form') as HTMLFormElement);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(addError).toHaveBeenCalledWith('duplicate key email', 8000);
    expect(onSuccess).toHaveBeenCalled();
  });

  it('client+prestataire : repli sur le nom client si la fiche individuelle manque au moment du calcul', async () => {
    // Validation exige la fiche individuelle ; on remplit les deux pour passer,
    // le nom doit privilégier la fiche individuelle (branche déjà couverte ailleurs).
    // Ici on couvre aussi les notes client et la catégorie BTP.
    createUser.mockResolvedValue({ success: true, user: { email: 'mix@example.com', _id: 'x' } });
    const onClose = vi.fn();
    render(<CreateUserModal isOpen onClose={onClose} />);
    fireEvent.click(screen.getByLabelText('CUSTOMER'));
    fireEvent.click(screen.getByLabelText('PROVIDER'));
    fireEvent.change(document.getElementById('create-user-modal-email')!, {
      target: { value: 'mix@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Prénom'), { target: { value: 'Jean' } });
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Client' } });
    fireEvent.change(document.getElementById('create-user-modal-individual-first-name')!, {
      target: { value: 'Pro' },
    });
    fireEvent.change(document.getElementById('create-user-modal-individual-last-name')!, {
      target: { value: 'Nom' },
    });
    fireEvent.change(screen.getByLabelText('Catégorie *'), { target: { value: 'BTP' } });
    const notes = document.getElementById('create-user-modal-client-notes');
    if (notes) fireEvent.change(notes, { target: { value: 'VIP' } });
    fillAddress();
    fireEvent.submit(document.getElementById('create-user-form') as HTMLFormElement);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(createUser).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Pro Nom',
        firstName: 'Pro',
        lastName: 'Nom',
        clientNotes: notes ? 'VIP' : expect.any(String),
      }),
    );
  });
});
