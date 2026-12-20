/**
 * Attribution prestataire : annulation fetch, data absente, fond pendant submit.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import AssignProviderModal from '@/components/bookings/AssignProviderModal';
import { useSimpleStore } from '@/store/simple-store';

const fetchMock = vi.mocked(global.fetch);

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('AssignProviderModal — branches restantes', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    useSimpleStore.setState({ notifications: [] });
  });

  it('ignore le résultat si le modal se ferme pendant le chargement', async () => {
    let resolveFetch: (value: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFetch = resolve as (value: Response) => void;
      }),
    );
    const { rerender } = render(
      <AssignProviderModal isOpen onClose={vi.fn()} bookingId="b1" />,
    );
    expect(fetchMock).toHaveBeenCalled();
    rerender(<AssignProviderModal isOpen={false} onClose={vi.fn()} bookingId="b1" />);
    await act(async () => {
      resolveFetch(
        jsonResponse(200, {
          success: true,
          data: [{ id: 'p1', name: 'A', email: 'a@ex.com' }],
        }),
      );
    });
  });

  it('traite une page sans data et bascule registered ↔ external', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    render(<AssignProviderModal isOpen onClose={vi.fn()} bookingId="b1" />);
    await waitFor(() => expect(screen.getByLabelText('Prestataire')).not.toBeDisabled());
    expect(screen.getAllByRole('option')).toHaveLength(1);

    fireEvent.click(screen.getByLabelText('Prestataire non enregistré (email)'));
    expect(screen.getByLabelText('Email du prestataire')).toBeInTheDocument();

    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        success: true,
        data: [{ id: 'p9', name: 'Clinique', email: 'c@ex.com' }],
      }),
    );
    fireEvent.click(screen.getByLabelText('Prestataire enregistré'));
    await screen.findByRole('option', { name: 'Clinique — c@ex.com' });
  });

  it('ne ferme pas sur le fond pendant une attribution en cours', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        success: true,
        data: [{ id: 'p1', name: 'Doc', email: 'd@ex.com' }],
      }),
    );
    let resolveAssign: (value: Response) => void = () => {};
    const onClose = vi.fn();
    const { container } = render(
      <AssignProviderModal isOpen onClose={onClose} bookingId="b1" />,
    );
    await screen.findByRole('option', { name: 'Doc — d@ex.com' });
    fireEvent.change(screen.getByLabelText('Prestataire'), { target: { value: 'p1' } });

    fetchMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveAssign = resolve as (value: Response) => void;
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Attribuer' }));
    expect(await screen.findByText('Attribution...')).toBeInTheDocument();

    fireEvent.click(container.firstChild as HTMLElement);
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => {
      resolveAssign(jsonResponse(200, { success: true }));
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('bascule tous les éléments partagés et attribue sans onAssigned', async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(200, {
          success: true,
          data: [{ id: 'p1', name: 'Doc', email: 'd@ex.com' }],
        }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { success: true }));
    const onClose = vi.fn();
    render(<AssignProviderModal isOpen onClose={onClose} bookingId="b2" />);
    await screen.findByRole('option', { name: 'Doc — d@ex.com' });
    fireEvent.change(screen.getByLabelText('Prestataire'), { target: { value: 'p1' } });

    fireEvent.click(screen.getByLabelText('Informations bénéficiaire'));
    fireEvent.click(screen.getByLabelText('Détails du service'));
    fireEvent.click(screen.getByLabelText('Informations de rendez-vous'));
    fireEvent.click(screen.getByLabelText('Options supplémentaires'));
    fireEvent.click(screen.getByRole('button', { name: 'Attribuer' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const body = JSON.parse((fetchMock.mock.calls[1]![1] as RequestInit).body as string);
    expect(body.sharedElements).toEqual({
      clientInfo: true,
      beneficiaryInfo: false,
      serviceDetails: false,
      paymentInfo: false,
      appointmentInfo: false,
      additionalOptions: false,
    });
  });
});
