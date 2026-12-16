/**
 * Branches restantes de GET/PUT/DELETE /api/bookings/[id].
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { BOOKING_STATUSES, ROLES } from '@/lib/constants';
import { ApiErrors } from '@/lib/api/error-handler';

const ID = '507f1f77bcf86cd799439011';

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  getDetails: vi.fn(),
  getBookingById: vi.fn(),
  updateBooking: vi.fn(),
  cancelBooking: vi.fn(),
  map: vi.fn(),
  mapMode: 'ok' as 'ok' | 'error' | 'raw',
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/services/booking/get-booking-details.use-case', () => ({
  getBookingDetailsUseCase: (input: Record<string, unknown>) => h.getDetails(input),
}));
vi.mock('@/services/booking/booking.service', () => ({
  bookingService: {
    getBookingById: (id: string) => h.getBookingById(id),
    updateBooking: (id: string, data: Record<string, unknown>) => h.updateBooking(id, data),
    cancelBooking: (id: string) => h.cancelBooking(id),
  },
}));
vi.mock('@/lib/mappers', () => ({
  bookingMapper: {
    map: (doc: Record<string, unknown>) => h.map(doc),
  },
}));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { DELETE, GET, PUT } from '@/app/api/bookings/[id]/route';

function session(roles?: string[], extra: Record<string, unknown> = {}) {
  const user: Record<string, unknown> = { id: 'user-1', ...extra };
  if (roles) user['roles'] = roles;
  h.auth.mockResolvedValue({ user } as never);
}

function existing(overrides: Record<string, unknown> = {}) {
  h.getBookingById.mockResolvedValue({
    id: ID,
    status: BOOKING_STATUSES.PENDING,
    metadata: { paymentStatus: 'pending', foo: 'bar' },
    ...overrides,
  } as never);
}

function updated(overrides: Record<string, unknown> = {}) {
  return {
    _id: ID,
    id: ID,
    reservationNumber: 'RES-1',
    requesterId: 'req',
    providerId: 'prov',
    serviceId: 'svc',
    serviceType: 'HEALTH',
    status: BOOKING_STATUSES.CONFIRMED,
    timeslot: '10:00',
    consultationMode: 'IN_PERSON',
    recipient: { firstName: 'Awa' },
    metadata: { foo: 'bar' },
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    appointmentDate: new Date('2026-03-01T00:00:00.000Z'),
    ...overrides,
  };
}

function rejectedParams(message: string): Promise<{ id: string }> {
  return {
    then(
      _resolve: (value: { id: string }) => unknown,
      reject?: (reason: unknown) => unknown,
    ) {
      if (reject) reject(new Error(message));
      else throw new Error(message);
    },
  } as Promise<{ id: string }>;
}

function put(
  body: unknown,
  params: Promise<{ id: string }> | { id: string } = { id: ID },
  headers?: Record<string, string>,
) {
  return PUT(
    new NextRequest(`http://localhost/api/bookings/${ID}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...(headers ?? {}) },
      body: JSON.stringify(body),
    }),
    { params },
  );
}

function lastUpdate(): Record<string, unknown> {
  const call = h.updateBooking.mock.calls.at(-1);
  return (call?.[1] ?? {}) as Record<string, unknown>;
}

describe('GET /api/bookings/[id] — branches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session([ROLES.CUSTOMER]);
    h.getDetails.mockResolvedValue({ id: ID, status: BOOKING_STATUSES.PENDING });
  });

  it('renvoie la réservation, y compris sans rôles et avec des params en promesse', async () => {
    const direct = await GET(new NextRequest(`http://localhost/api/bookings/${ID}`), { params: { id: ID } });
    expect((await direct.json()).booking.id).toBe(ID);
    expect(h.getDetails).toHaveBeenCalledWith({
      bookingId: ID,
      userId: 'user-1',
      roles: [ROLES.CUSTOMER],
    });

    h.auth.mockResolvedValue({ user: { id: 'user-1' } } as never);
    const promised = await GET(new NextRequest(`http://localhost/api/bookings/${ID}`, {
      headers: { 'x-request-id': 'req-get' },
    }), { params: Promise.resolve({ id: ID }) });
    expect(promised.status).toBe(200);
    expect(h.getDetails).toHaveBeenLastCalledWith({
      bookingId: ID,
      userId: 'user-1',
      roles: [],
    });
  });

  it('répond 401, 404 ou 500 selon la session et le cas d’usage', async () => {
    h.auth.mockResolvedValue(null as never);
    expect((await GET(new NextRequest(`http://localhost/api/bookings/${ID}`), { params: { id: ID } })).status).toBe(401);

    h.auth.mockResolvedValue({ user: {} } as never);
    expect((await GET(new NextRequest(`http://localhost/api/bookings/${ID}`), { params: { id: ID } })).status).toBe(401);

    session([ROLES.CUSTOMER]);
    h.getDetails.mockRejectedValueOnce(ApiErrors.NOT_FOUND);
    expect((await GET(new NextRequest(`http://localhost/api/bookings/${ID}`), { params: { id: ID } })).status).toBe(404);

    h.getDetails.mockRejectedValueOnce(new Error('db'));
    expect((await GET(new NextRequest(`http://localhost/api/bookings/${ID}`), { params: { id: ID } })).status).toBe(500);
  });
});

describe('PUT /api/bookings/[id] — branches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.mapMode = 'ok';
    session([ROLES.ADMIN], { name: 'Ada' });
    existing();
    h.updateBooking.mockResolvedValue(updated() as never);
    h.map.mockImplementation((doc: Record<string, unknown>) => {
      if (h.mapMode === 'error') throw new Error('mapping');
      if (h.mapMode === 'raw') throw 'mapping';
      return { id: doc['id'], status: doc['status'] };
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('refuse l’accès, l’identifiant et des paramètres illisibles', async () => {
    h.auth.mockResolvedValue(null as never);
    expect((await put({ status: BOOKING_STATUSES.CONFIRMED })).status).toBe(401);

    session([ROLES.CSM]);
    expect((await put({ status: BOOKING_STATUSES.CONFIRMED })).status).toBe(403);

    session([ROLES.ADMIN]);
    expect((await put({ status: BOOKING_STATUSES.CONFIRMED }, { id: 'bad-id' })).status).toBe(400);

    session([ROLES.ADMIN]);
    expect((await put({ status: BOOKING_STATUSES.CONFIRMED }, rejectedParams('params'))).status).toBe(400);

    session([ROLES.SUPERADMIN, ROLES.CSM], { name: 'Ada' });
    expect((await put({ status: BOOKING_STATUSES.CONFIRMED })).status).toBe(200);
  });

  it('enregistre la prise en charge et le paiement selon le statut précédent', async () => {
    const confirmed = await put(
      { status: BOOKING_STATUSES.CONFIRMED },
      { id: ID },
      { 'x-request-id': 'req-put' },
    );
    expect(confirmed.status).toBe(200);
    const meta = lastUpdate()['metadata'] as Record<string, unknown>;
    expect(meta['takenChargeBy']).toBe('user-1');
    expect(meta['takenChargeByName']).toBe('Ada');
    expect(meta['paymentStatus']).toBe('confirmed');
    expect(meta['paymentPending']).toBe(false);
    expect(typeof meta['takenChargeAt']).toBe('string');

    session([ROLES.ADMIN]);
    existing({ metadata: { paymentStatus: 'pending' } });
    await put({ status: BOOKING_STATUSES.CONFIRMED });
    const noName = lastUpdate()['metadata'] as Record<string, unknown>;
    expect(noName['takenChargeBy']).toBe('user-1');
    expect(noName['takenChargeByName']).toBeUndefined();

    for (const paymentStatus of ['confirmed', 'completed', 'succeeded']) {
      existing({ status: BOOKING_STATUSES.PENDING, metadata: { paymentStatus } });
      await put({ status: BOOKING_STATUSES.FINISHED });
      const kept = lastUpdate()['metadata'] as Record<string, unknown>;
      expect(kept['paymentStatus']).toBe(paymentStatus);
      expect(kept['paymentPending']).toBeUndefined();
      expect(kept['takenChargeBy']).toBeUndefined();
    }

    existing({ status: BOOKING_STATUSES.PENDING, metadata: {} });
    await put({ status: BOOKING_STATUSES.FINISHED });
    expect((lastUpdate()['metadata'] as Record<string, unknown>)['paymentStatus']).toBe('confirmed');

    existing({ status: BOOKING_STATUSES.CONFIRMED, metadata: {} });
    await put({ status: BOOKING_STATUSES.CONFIRMED });
    expect(lastUpdate()).not.toHaveProperty('metadata');

    existing({ status: BOOKING_STATUSES.CONFIRMED, metadata: { foo: 1 } });
    await put({ status: BOOKING_STATUSES.CONFIRMED });
    expect(lastUpdate()['metadata']).toEqual({ foo: 1 });

    existing({ metadata: undefined });
    await put({ status: BOOKING_STATUSES.CANCELLED });
    expect(lastUpdate()).toEqual({ status: BOOKING_STATUSES.CANCELLED });
  });

  it('applique la date, le créneau, le mode et des métadonnées qui écrasent le statut', async () => {
    h.auth.mockResolvedValue({ user: { id: 'user-1' } } as never);
    const when = new Date('2026-04-01T00:00:00.000Z');
    const request = new NextRequest(`http://localhost/api/bookings/${ID}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    vi.spyOn(request, 'json').mockResolvedValue({
      appointmentDate: when,
      timeslot: '11:00',
      consultationMode: 'TELEMEDICINE',
    });
    expect((await PUT(request, { params: Promise.resolve({ id: ID }) })).status).toBe(200);
    const dated = lastUpdate();
    expect(dated['appointmentDate']).toEqual(when);
    expect(dated['timeslot']).toBe('11:00');
    expect(dated['consultationMode']).toBe('TELEMEDICINE');
    expect(dated['status']).toBeUndefined();

    await put({
      status: BOOKING_STATUSES.CONFIRMED,
      appointmentDate: '2026-05-01T00:00:00.000Z',
      metadata: { custom: true },
    });
    const overwritten = lastUpdate();
    expect(overwritten['appointmentDate']).toBeInstanceOf(Date);
    expect(overwritten['metadata']).toEqual({ custom: true });
  });

  it('répond 404 si la réservation manque avant ou après mise à jour', async () => {
    h.getBookingById.mockResolvedValue(null as never);
    expect((await put({ status: BOOKING_STATUSES.CONFIRMED })).status).toBe(404);

    existing();
    h.updateBooking.mockResolvedValue(null as never);
    expect((await put({ timeslot: '09:00' })).status).toBe(404);
  });

  it('retombe sur un mapping manuel si le mapper échoue', async () => {
    h.mapMode = 'error';
    h.updateBooking.mockResolvedValue(updated({
      appointmentDate: new Date('2026-03-01T00:00:00.000Z'),
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: '2026-01-02T00:00:00.000Z',
    }) as never);
    const first = await (await put({ timeslot: '10:00' })).json();
    expect(first.booking.appointmentDate).toBe('2026-03-01T00:00:00.000Z');
    expect(first.booking.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(first.booking.updatedAt).toBe('2026-01-02T00:00:00.000Z');

    h.mapMode = 'raw';
    h.updateBooking.mockResolvedValue(updated({
      appointmentDate: '2026-06-01T00:00:00.000Z',
      createdAt: '2026-01-03T00:00:00.000Z',
      updatedAt: new Date('2026-01-04T00:00:00.000Z'),
    }) as never);
    const second = await (await put({ timeslot: '10:00' })).json();
    expect(second.booking.appointmentDate).toBe('2026-06-01T00:00:00.000Z');
    expect(second.booking.createdAt).toBe('2026-01-03T00:00:00.000Z');

    h.updateBooking.mockResolvedValue(updated({ appointmentDate: undefined }) as never);
    const third = await (await put({ timeslot: '10:00' })).json();
    expect(third.booking.appointmentDate).toBeUndefined();

    h.mapMode = 'ok';
    h.updateBooking.mockResolvedValue(updated({ appointmentDate: undefined }) as never);
    await put({ timeslot: '12:00' });
    const passed = h.map.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(passed).not.toHaveProperty('appointmentDate');
  });

  it('distingue 404, le détail de développement et le message générique', async () => {
    h.updateBooking.mockRejectedValueOnce(new Error('Réservation non trouvée'));
    expect((await put({ timeslot: '10:00' })).status).toBe(404);

    vi.stubEnv('NODE_ENV', 'development');
    h.updateBooking.mockRejectedValueOnce(new Error('db down'));
    const dev = await (await put({ timeslot: '10:00' })).json();
    expect(dev.error).toBe('db down');
    expect(String(dev.details)).toContain('Error');

    h.updateBooking.mockRejectedValueOnce('panne' as never);
    const raw = await (await put({ timeslot: '10:00' })).json();
    expect(raw.error).toBe('Erreur lors de la mise à jour de la réservation');
    expect(raw.details).toBeUndefined();

    vi.stubEnv('NODE_ENV', 'production');
    h.updateBooking.mockRejectedValueOnce(new Error('db down'));
    const prod = await put({ timeslot: '10:00' });
    const prodBody = await prod.json();
    expect(prod.status).toBe(500);
    expect(prodBody.error).toBe('Erreur lors de la mise à jour de la réservation');
    expect(prodBody.details).toBeUndefined();
  });
});

describe('DELETE /api/bookings/[id] — branches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session([ROLES.CUSTOMER]);
    h.cancelBooking.mockResolvedValue({ id: ID, status: BOOKING_STATUSES.CANCELLED });
  });

  function del(params: Promise<{ id: string }> | { id: string } = { id: ID }, headers?: Record<string, string>) {
    const request = headers
      ? new NextRequest(`http://localhost/api/bookings/${ID}`, { method: 'DELETE', headers })
      : new NextRequest(`http://localhost/api/bookings/${ID}`, { method: 'DELETE' });
    return DELETE(request, { params });
  }

  it('annule, ou refuse selon la session, l’identifiant et le message d’erreur', async () => {
    const ok = await del(Promise.resolve({ id: ID }), { 'x-request-id': 'req-del' });
    expect((await ok.json()).success).toBe(true);

    h.auth.mockResolvedValue(null as never);
    expect((await del()).status).toBe(401);

    h.auth.mockResolvedValue({ user: { id: 'user-1' } } as never);
    expect((await del({ id: 'bad-id' })).status).toBe(400);

    session([ROLES.CUSTOMER]);
    h.cancelBooking.mockRejectedValueOnce(new Error('Réservation non trouvée'));
    expect((await del()).status).toBe(404);

    h.cancelBooking.mockRejectedValueOnce(new Error('Réservation déjà annulée'));
    expect((await del()).status).toBe(400);

    h.cancelBooking.mockRejectedValueOnce(new Error('Réservation terminée'));
    expect((await del()).status).toBe(400);

    h.cancelBooking.mockRejectedValueOnce(new Error('db'));
    expect((await del()).status).toBe(500);

    h.cancelBooking.mockRejectedValueOnce('panne' as never);
    const raw = await del();
    expect(raw.status).toBe(500);
    expect((await raw.json()).error).toBe("Erreur lors de l'annulation de la réservation");
  });
});
