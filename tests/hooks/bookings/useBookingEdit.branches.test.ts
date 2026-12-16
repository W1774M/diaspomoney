/**
 * Branches restantes de useBookingEdit : prix, remise, rendez-vous, erreurs.
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ addSuccess: vi.fn(), addError: vi.fn() }));
vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => ({ addSuccess: h.addSuccess, addError: h.addError }),
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import { useBookingEdit } from '@/hooks/bookings/useBookingEdit';

const json = (body: unknown, ok = true) => ({ ok, json: async () => body }) as Response;

function setup(booking: unknown) {
  const refetch = vi.fn(async () => undefined);
  return { refetch, ...renderHook(() => useBookingEdit({ booking: booking as never, bookingId: 'b1', refetch })) };
}

beforeEach(() => {
  vi.mocked(fetch).mockReset();
  h.addSuccess.mockReset();
  h.addError.mockReset();
});

describe('useBookingEdit — branches', () => {
  it('ignore une réservation sans métadonnées et un prix nul ou numérique', () => {
    const empty = setup({ id: 'b1' });
    expect(empty.result.current.editData).toEqual({});

    const numeric = setup({
      id: 'b1',
      metadata: { servicePrice: 12, clientFirstName: 'Awa' },
      recipient: { lastName: 'Bah' },
    });
    expect(numeric.result.current.editData).toMatchObject({ servicePrice: 12, beneficiaryLastName: 'Bah' });

    const nul = setup({ id: 'b1', metadata: { servicePrice: null } });
    expect(nul.result.current.editData.servicePrice).toBeUndefined();
  });

  it('valide un code sur un prix de base numérique, sinon zéro', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(json({ success: false }));
    const { result } = setup({
      id: 'b1',
      metadata: { basePrice: 40, additionalOptions: [{ price: 0 }, {}] },
    });
    await act(() => result.current.validatePromotionCode('CODE'));
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0]?.[1]?.body))).toMatchObject({ amount: 40 });

    vi.mocked(fetch).mockResolvedValueOnce(json({ success: false }));
    const zero = setup({ id: 'b1', metadata: { basePrice: { brut: 1 } } });
    await act(() => zero.result.current.validatePromotionCode('ZERO'));
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls.at(-1)?.[1]?.body))).toMatchObject({ amount: 0 });
  });

  it('enregistre une remise chiffrée, un rendez-vous texte, et seulement le téléphone', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      json({
        success: true,
        valid: true,
        code: { _id: 'pc9', label: 'FIXE', percentage: 0 },
        discount: { amount: 7 },
      }),
    );
    const { result } = setup({
      id: 'b1',
      serviceId: 'svc',
      metadata: { basePrice: '10', clientFirstName: 'Awa', additionalOptions: '[{"id":"o","price":1}]' },
      recipient: { phone: '+221' },
    });
    await act(() => result.current.validatePromotionCode('FIXE'));
    act(() =>
      result.current.setEditData({
        ...result.current.editData,
        appointmentDate: '2026-04-01',
        timeslot: '14:00',
      }),
    );
    vi.mocked(fetch).mockResolvedValueOnce(json({ success: true }));
    await act(() => result.current.saveBooking());

    const body = JSON.parse(String(vi.mocked(fetch).mock.calls.at(-1)?.[1]?.body));
    expect(body.metadata).toMatchObject({
      promotionCode: 'FIXE',
      promotionCodeId: 'pc9',
      discountAmount: 7,
      beneficiaryPhone: '+221',
    });
    expect(body.appointmentDate).toBe('2026-04-01');
    expect(body.timeslot).toBe('14:00');
  });

  it('retombe sur le pourcentage du code et sur les options déjà en métadonnées', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      json({ success: true, valid: true, code: { id: 'pc3', label: 'P20', percentage: 20 }, discount: {} }),
    );
    const { result } = setup({
      id: 'b1',
      metadata: { basePrice: 50, additionalOptions: '[{"id":"o","price":1}]' },
    });
    await act(() => result.current.validatePromotionCode('P20'));
    act(() => {
      const { additionalOptions: _retire, appointmentDate: _date, timeslot: _slot, ...reste } = result.current.editData;
      result.current.setEditData(reste);
    });
    vi.mocked(fetch).mockResolvedValueOnce(json({ success: true }));
    await act(() => result.current.saveBooking());
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls.at(-1)?.[1]?.body));
    expect(body.metadata.discountAmount).toBe(10);
    expect(body.metadata.additionalOptions).toBe('[{"id":"o","price":1}]');
    expect(body).not.toHaveProperty('appointmentDate');
    expect(body).not.toHaveProperty('timeslot');
  });

  it('signale une erreur qui n’est pas une Error', async () => {
    vi.mocked(fetch).mockRejectedValueOnce('panne');
    const { result } = setup({ id: 'b1', metadata: {} });
    await act(() => result.current.saveBooking());
    expect(h.addError).toHaveBeenCalledWith('Erreur lors de la mise à jour : Erreur inconnue');
  });
});
