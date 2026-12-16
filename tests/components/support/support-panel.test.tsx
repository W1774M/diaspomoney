/**
 * Fiche support : chargement, actions avec motif, consultation, historique.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { update, addSuccess, addError } = vi.hoisted(() => ({
  update: vi.fn(),
  addSuccess: vi.fn(),
  addError: vi.fn(),
}));

vi.mock('next-auth/react', () => ({
  useSession: () => ({ update }),
}));
vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => ({ addSuccess, addError }),
}));

import { SupportPanel } from '@/components/support/SupportPanel';

const fetchMock = vi.mocked(global.fetch);

function summary(partial: Record<string, unknown> = {}) {
  return {
    user: {
      id: 'u1',
      name: 'Awa',
      status: 'ACTIVE',
      emailVerified: false,
      email: 'awa@example.com',
    },
    counts: { bookingsAsCustomer: 2, bookingsAsProvider: 0, transactions: 1, invoices: 3 },
    canImpersonate: true,
    history: [
      {
        id: 'h1',
        action: 'SUPPORT_ACCOUNT_SUSPENDED',
        at: '2026-01-02T10:00:00.000Z',
        adminName: 'Bill',
        reason: 'impayé',
      },
      {
        id: 'h2',
        action: 'UNKNOWN_ACTION',
        at: '2026-01-03T10:00:00.000Z',
        adminName: '',
        reason: '',
      },
    ],
    ...partial,
  };
}

function json(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

describe('SupportPanel', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    update.mockReset();
    addSuccess.mockReset();
    addError.mockReset();
  });

  it('affiche l’erreur de chargement', async () => {
    fetchMock.mockResolvedValueOnce(json(403, { error: 'Réservé au support' }));
    render(<SupportPanel userId="u1" />);
    expect(await screen.findByText('Réservé au support')).toBeInTheDocument();
  });

  it('suspend après un motif et recharge la fiche', async () => {
    const onChanged = vi.fn();
    fetchMock
      .mockResolvedValueOnce(json(200, { data: summary() }))
      .mockResolvedValueOnce(json(200, { message: 'Compte suspendu' }))
      .mockResolvedValueOnce(json(200, { data: summary({ history: [] }) }));

    render(<SupportPanel userId="u 1" onChanged={onChanged} />);
    fireEvent.click(await screen.findByRole('button', { name: /Suspendre le compte/ }));
    const confirm = screen.getByRole('button', { name: 'Confirmer' });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Motif/), { target: { value: 'impayé long' } });
    fireEvent.click(confirm);

    await waitFor(() => expect(addSuccess).toHaveBeenCalledWith('Compte suspendu', 5000));
    expect(onChanged).toHaveBeenCalled();
    expect(await screen.findByText('Aucune intervention.')).toBeInTheDocument();
    expect(screen.getByText('Non')).toBeInTheDocument();
  });

  it('réactive un compte suspendu et annule la saisie', async () => {
    fetchMock.mockResolvedValueOnce(
      json(200, {
        data: summary({
          canImpersonate: false,
          user: {
            id: 'u1',
            name: 'Awa',
            status: 'SUSPENDED',
            emailVerified: true,
            email: 'awa@example.com',
          },
          history: [],
        }),
      }),
    );
    render(<SupportPanel userId="u1" />);
    expect(await screen.findByText('Oui')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Réactiver le compte/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByLabelText(/Motif/)).not.toBeInTheDocument();
  });

  it('démarre une consultation ou signale l’échec', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    fetchMock
      .mockResolvedValueOnce(json(200, { data: summary({ history: [] }) }))
      .mockResolvedValueOnce(json(200, { data: { ticketId: 't1' } }));
    update.mockResolvedValueOnce({ impersonation: { ticketId: 't1' } });

    const first = render(<SupportPanel userId="u1" />);
    fireEvent.click(await screen.findByRole('button', { name: /Voir en tant que/ }));
    expect(screen.getByText(/30 minutes/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Motif/), { target: { value: 'ticket 12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/dashboard'));
    first.unmount();

    fetchMock
      .mockResolvedValueOnce(json(200, { data: summary({ history: [] }) }))
      .mockResolvedValueOnce(json(500, { error: 'Consultation impossible' }));
    render(<SupportPanel userId="u1" />);
    fireEvent.click(await screen.findByRole('button', { name: /Envoyer un lien/ }));
    fireEvent.change(screen.getByLabelText(/Motif/), { target: { value: 'oubli' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    await waitFor(() =>
      expect(addError).toHaveBeenCalledWith('Consultation impossible', 8000),
    );
  });
});
