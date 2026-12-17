// @vitest-environment node
/**
 * Branches encore ouvertes de POST /api/bookings/track-progress.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({
  createBooking: vi.fn(async (_data: Record<string, unknown>) => ({ id: 'draft-1' })),
  updateBooking: vi.fn(async (_id: string, _data: Record<string, unknown>) => ({ id: 'draft-1' })),
}));

vi.mock('@/services/booking/booking.service', () => ({
  bookingService: {
    createBooking: (data: Record<string, unknown>) => h.createBooking(data),
    updateBooking: (id: string, data: Record<string, unknown>) => h.updateBooking(id, data),
  },
}));
vi.mock('@/lib/logger', () => ({
  childLogger: (_ctx: Record<string, unknown>) => ({
    info: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    warn: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    error: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    debug: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
  }),
}));

import { POST } from '@/app/api/bookings/track-progress/route';

const url = 'http://localhost/api/bookings/track-progress';

function post(body: unknown, withHeaders: boolean) {
  const payload = JSON.stringify(body);
  if (withHeaders) {
    return POST(
      new NextRequest(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-request-id': 'req-track' },
        body: payload,
      }),
    );
  }
  return POST(new NextRequest(url, { method: 'POST', body: payload }));
}

beforeEach(() => {
  vi.clearAllMocks();
  h.createBooking.mockResolvedValue({ id: 'draft-1' });
  h.updateBooking.mockResolvedValue({ id: 'draft-1' });
});

describe('branches restantes /api/bookings/track-progress', () => {
  it('crée un brouillon pour un bénéficiaire et un historique non tableau', async () => {
    h.createBooking.mockResolvedValueOnce({ _id: { toString: () => 'only-id' } } as never);
    const response = await post(
      {
        step: 1,
        stepName: 'beneficiaire',
        serviceType: 'EDUCATION',
        clientInfo: { email: 'ada@example.com' },
        beneficiaryInfo: { email: 'ben@example.com' },
        metadata: { progressHistory: { legacy: true }, keep: 1 },
      },
      true,
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.bookingId).toBe('only-id');
    expect(h.createBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        serviceId: 'draft',
        recipient: { firstName: '', lastName: '', phone: '' },
        metadata: expect.objectContaining({
          progressHistory: [expect.objectContaining({ step: 1 })],
        }),
      }),
    );
  });

  it('recrée sans bénéficiaire quand les infos client sont vides', async () => {
    h.updateBooking.mockRejectedValueOnce(new Error('not found'));
    const response = await post(
      {
        step: 2,
        stepName: 'reprise',
        serviceType: 'HEALTH',
        bookingId: 'stale',
        clientInfo: { email: 'ada@example.com' },
      },
      false,
    );

    expect(response.status).toBe(200);
    expect(h.createBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        serviceId: 'draft',
        recipient: { firstName: '', lastName: '', phone: '' },
      }),
    );
  });

  it('recrée à partir du bénéficiaire si la mise à jour échoue', async () => {
    h.updateBooking.mockRejectedValueOnce(new Error('not found'));
    const response = await post(
      {
        step: 3,
        stepName: 'benef',
        serviceType: 'BTP',
        bookingId: 'stale',
        beneficiaryInfo: { firstName: 'Ben' },
        clientInfo: { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', phone: '+33' },
      },
      true,
    );

    expect(response.status).toBe(200);
    expect(h.createBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        recipient: { firstName: 'Ben', lastName: '', phone: '' },
      }),
    );
  });
});
