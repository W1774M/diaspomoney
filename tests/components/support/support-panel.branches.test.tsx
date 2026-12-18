/**
 * Fiche support : messages par défaut, compte admin et consultation sans session.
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
      emailVerified: true,
      email: 'awa@example.com',
    },
    counts: { bookingsAsCustomer: 0, bookingsAsProvider: 0, transactions: 0, invoices: 0 },
    canImpersonate: true,
    history: [],
    ...partial,
  };
}

function json(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

describe('SupportPanel — branches restantes', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    update.mockReset();
    addSuccess.mockReset();
    addError.mockReset();
  });

  it('affiche le message par défaut si le chargement échoue sans détail', async () => {
    fetchMock.mockResolvedValueOnce(json(500, {}));
    const first = render(<SupportPanel userId="u1" />);
    expect(await screen.findByText('Fiche support indisponible')).toBeInTheDocument();
    first.unmount();

    fetchMock.mockRejectedValueOnce('panne');
    render(<SupportPanel userId="u1" />);
    expect(await screen.findByText('Fiche support indisponible')).toBeInTheDocument();
  });

  it('signale qu’un administrateur ne peut pas être consulté', async () => {
    fetchMock.mockResolvedValueOnce(
      json(200, {
        data: summary({
          canImpersonate: false,
          user: { id: 'u1', name: 'Admin', status: 'ACTIVE', emailVerified: false, email: '' },
        }),
      }),
    );
    render(<SupportPanel userId="u1" />);
    expect(await screen.findByText(/ne peuvent pas être consultés/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /réinitialisation/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Suspendre/ })).not.toBeInTheDocument();
  });

  it('confirme sans message, refuse sans détail, et abandonne une session vide', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { data: summary() }))
      .mockResolvedValueOnce(json(200, {}))
      .mockResolvedValueOnce(json(200, { data: summary() }));
    const first = render(<SupportPanel userId="u1" />);
    fireEvent.click(await screen.findByRole('button', { name: /réinitialisation/ }));
    fireEvent.change(screen.getByLabelText(/Motif/), { target: { value: 'oubli' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    await waitFor(() => expect(addSuccess).toHaveBeenCalledWith('Action effectuée', 5000));
    first.unmount();

    fetchMock
      .mockResolvedValueOnce(json(200, { data: summary() }))
      .mockResolvedValueOnce(json(500, {}));
    const second = render(<SupportPanel userId="u1" />);
    fireEvent.click(await screen.findByRole('button', { name: /Suspendre/ }));
    fireEvent.change(screen.getByLabelText(/Motif/), { target: { value: 'abus constaté' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    await waitFor(() => expect(addError).toHaveBeenCalledWith('Action impossible', 8000));
    second.unmount();

    fetchMock
      .mockResolvedValueOnce(json(200, { data: summary() }))
      .mockResolvedValueOnce(json(200, { data: { ticketId: 't1' } }));
    update.mockResolvedValueOnce({});
    render(<SupportPanel userId="u1" />);
    fireEvent.click(await screen.findByRole('button', { name: /Voir en tant que/ }));
    fireEvent.change(screen.getByLabelText(/Motif/), { target: { value: 'ticket' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    await waitFor(() =>
      expect(addError).toHaveBeenCalledWith('La consultation n’a pas pu démarrer. Réessayez.', 8000),
    );
  });
});
