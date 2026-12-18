/**
 * Branches restantes de POST/DELETE /api/bookings/[id]/assign-provider.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { ROLES } from '@/lib/constants';

const BOOKING_ID = '507f1f77bcf86cd799439011';

type UpdateSnap = { providerId: unknown; metadata?: Record<string, unknown> };

const h = vi.hoisted(() => {
  const state: { booking: Record<string, unknown>; updates: UpdateSnap[] } = {
    booking: {},
    updates: [],
  };

  const apply = async (_id: string, data: Record<string, unknown>) => {
    const meta = data['metadata'];
    const snap: UpdateSnap = { providerId: data['providerId'] };
    if (meta && typeof meta === 'object' && !Array.isArray(meta)) {
      snap.metadata = { ...(meta as Record<string, unknown>) };
    }
    state.updates.push(snap);

    const next: Record<string, unknown> = { ...state.booking };
    if ('providerId' in data) next['providerId'] = data['providerId'];
    if (meta && typeof meta === 'object') next['metadata'] = meta;
    state.booking = next;
    return next;
  };

  return {
    state,
    apply,
    auth: vi.fn(),
    getBookingById: vi.fn(async (_id: string): Promise<Record<string, unknown> | null> => state.booking),
    updateBooking: vi.fn(apply),
    findById: vi.fn(async (_id: string) => ({ name: 'Dr House', email: 'house@example.com' }) as Record<string, unknown> | null),
    sendEmail: vi.fn(async (_args: Record<string, unknown>) => true as boolean),
  };
});

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/services/booking/booking.service', () => ({
  bookingService: {
    getBookingById: (id: string) => h.getBookingById(id),
    updateBooking: (id: string, data: Record<string, unknown>) => h.updateBooking(id, data),
  },
}));
vi.mock('@/repositories', () => ({
  getUserRepository: () => ({
    findById: (id: string) => h.findById(id),
  }),
}));
vi.mock('@/lib/email/resend', () => ({
  sendExternalProviderAssignmentEmail: (args: Record<string, unknown>) => h.sendEmail(args),
}));
vi.mock('@/lib/mappers', () => ({
  bookingMapper: {
    map: (doc: Record<string, unknown>) => ({
      id: doc['id'],
      providerId: doc['providerId'],
      ...(doc['appointmentDate'] ? { appointmentDate: true } : {}),
    }),
  },
}));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { DELETE, POST } from '@/app/api/bookings/[id]/assign-provider/route';

function booking(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: BOOKING_ID,
    _id: BOOKING_ID,
    reservationNumber: 'RES-1',
    requesterId: 'client-1',
    providerId: 'prov-old',
    serviceId: 'svc-1',
    serviceType: 'HEALTH',
    status: 'PENDING',
    appointmentDate: new Date('2026-12-01T10:00:00.000Z'),
    timeslot: '10:00',
    recipient: { firstName: 'Ben', lastName: 'Efi', phone: '+221' },
    metadata: {
      clientFirstName: 'Ada',
      clientLastName: 'Lovelace',
      clientEmail: 'ada@example.com',
      clientPhone: '+336',
      serviceLabel: 'Consultation',
    },
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function useBooking(overrides: Record<string, unknown> = {}, omit: readonly string[] = []) {
  const next = booking(overrides);
  for (const key of omit) delete next[key];
  h.state.booking = next;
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

function post(
  id: string,
  body: unknown,
  params: Promise<{ id: string }> | { id: string } = Promise.resolve({ id }),
  headers?: Record<string, string>,
) {
  return POST(
    new NextRequest(`http://localhost/api/bookings/${id}/assign-provider`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(headers ?? {}) },
      body: JSON.stringify(body),
    }),
    { params },
  );
}

function del(
  id: string,
  params: Promise<{ id: string }> | { id: string } = Promise.resolve({ id }),
) {
  return DELETE(
    new NextRequest(`http://localhost/api/bookings/${id}/assign-provider`, { method: 'DELETE' }),
    { params },
  );
}

function emailArg(): Record<string, unknown> {
  const call = h.sendEmail.mock.calls[0];
  if (!call) throw new Error('email non envoyé');
  return call[0];
}

beforeEach(() => {
  h.state.booking = booking();
  h.state.updates.length = 0;
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { id: 'admin-1', roles: [ROLES.ADMIN] } });
  h.getBookingById.mockReset();
  h.getBookingById.mockImplementation(async (_id: string) => h.state.booking);
  h.updateBooking.mockReset();
  h.updateBooking.mockImplementation(h.apply);
  h.findById.mockReset();
  h.findById.mockResolvedValue({ name: 'Dr House', email: 'house@example.com' });
  h.sendEmail.mockReset();
  h.sendEmail.mockResolvedValue(true);
});

describe('POST assign-provider — accès', () => {
  it.each([
    ['session nulle', null],
    ['sans utilisateur', {}],
    ['sans id', { user: { roles: [ROLES.ADMIN] } }],
  ])('répond 401 si %s', async (_label, session) => {
    h.auth.mockResolvedValue(session);
    const res = await post(BOOKING_ID, { mode: 'registered', providerId: 'prov-1' });
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('Non autorisé');
  });

  it('un superadmin peut attribuer, un client non', async () => {
    h.auth.mockResolvedValue({ user: { id: 'sa-1', roles: [ROLES.SUPERADMIN] } });
    const ok = await post(
      BOOKING_ID,
      { mode: 'registered', providerId: 'prov-1' },
      Promise.resolve({ id: BOOKING_ID }),
      { 'x-request-id': 'req-9' },
    );
    expect(ok.status).toBe(200);

    h.auth.mockResolvedValue({ user: { id: 'c-1', roles: [ROLES.CUSTOMER] } });
    const denied = await post(BOOKING_ID, { mode: 'registered', providerId: 'prov-1' });
    expect(denied.status).toBe(403);
    expect((await denied.json()).error).toContain('attribuer');

    h.auth.mockResolvedValue({ user: { id: 'c-2' } });
    expect((await post(BOOKING_ID, { mode: 'registered', providerId: 'prov-1' })).status).toBe(403);
  });

  it('refuse un id de réservation ou un corps invalide', async () => {
    expect((await post('nope', { mode: 'registered', providerId: 'prov-1' })).status).toBe(400);
    const bad = await post(BOOKING_ID, { mode: 'registered' });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBe('Données invalides');
  });
});

describe('POST assign-provider — prestataire enregistré', () => {
  it.each([
    [{ name: 'Dr House', email: 'a@b.c' }, 'Dr House', 'a@b.c'],
    [{ firstName: 'Greg', lastName: 'House', email: 'a@b.c' }, 'Greg House', 'a@b.c'],
    [{ firstName: 'Greg', email: 'a@b.c' }, 'Greg', 'a@b.c'],
    [{ lastName: 'House' }, 'House', undefined],
    [{}, undefined, undefined],
  ] as const)('compose le nom %#', async (user, expectedName, expectedEmail) => {
    h.findById.mockResolvedValueOnce({ ...user });
    const res = await post(BOOKING_ID, {
      mode: 'registered',
      providerId: 'prov-1',
      sharedElements: { clientInfo: false, paymentInfo: true },
    });
    expect(res.status).toBe(200);
    const meta = h.state.updates[0]?.metadata;
    expect(meta?.['assignedProviderType']).toBe('REGISTERED');
    expect(meta?.['assignedProviderId']).toBe('prov-1');
    expect(meta?.['assignedProviderName']).toBe(expectedName);
    expect(meta?.['assignedProviderEmail']).toBe(expectedEmail);
    expect(meta?.['sharedElements']).toEqual(
      expect.objectContaining({ clientInfo: false, paymentInfo: true }),
    );
    expect(h.sendEmail).not.toHaveBeenCalled();
    const body = await res.json();
    expect(body.booking.appointmentDate).toBe(true);
  });

  it('retire les traces d’email externe et tolère une recherche en échec', async () => {
    useBooking({
      metadata: {
        assignedProviderExternalEmailSentAt: 'yesterday',
        assignedProviderExternalEmailStatus: 'sent',
        clientFirstName: 'Ada',
      },
    });
    h.findById.mockRejectedValueOnce(new Error('db down'));
    const res = await post(BOOKING_ID, { mode: 'registered', providerId: 'prov-1' });
    expect(res.status).toBe(200);
    const meta = h.state.updates[0]?.metadata;
    expect(meta).not.toHaveProperty('assignedProviderExternalEmailSentAt');
    expect(meta).not.toHaveProperty('assignedProviderExternalEmailStatus');
    expect(meta?.['clientFirstName']).toBe('Ada');
    expect(meta?.['assignedProviderName']).toBeUndefined();
  });

  it('répond 404 si le prestataire n’existe pas', async () => {
    h.findById.mockResolvedValueOnce(null);
    const res = await post(BOOKING_ID, { mode: 'registered', providerId: 'prov-1' });
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('Prestataire non trouvé');
  });

  it('part de métadonnées nulles et omet la date du document mappé', async () => {
    useBooking({ metadata: null }, ['appointmentDate']);
    const res = await post(BOOKING_ID, { mode: 'registered', providerId: 'prov-1' });
    expect(res.status).toBe(200);
    expect(h.state.updates[0]?.metadata?.['sharedElements']).toEqual({
      clientInfo: true,
      beneficiaryInfo: true,
      serviceDetails: true,
      paymentInfo: false,
      appointmentInfo: true,
      additionalOptions: true,
    });
    expect((await res.json()).booking.appointmentDate).toBeUndefined();
  });
});

describe('POST assign-provider — prestataire externe', () => {
  it('envoie un email complet et mémorise le statut sent', async () => {
    const res = await post(BOOKING_ID, {
      mode: 'external',
      providerEmail: 'ext@example.com',
      providerName: 'Cabinet Ext',
      sharedElements: { appointmentInfo: true },
    });
    expect(res.status).toBe(200);
    const args = emailArg();
    expect(args['to']).toBe('ext@example.com');
    expect(args['providerName']).toBe('Cabinet Ext');
    expect(args['reservationNumber']).toBe('RES-1');
    expect(args['serviceName']).toBe('Consultation');
    expect(args['appointmentTime']).toBe('10:00');
    expect(args['appointmentDate']).toEqual(expect.stringContaining('2026'));
    expect(args['clientName']).toBe('Ada Lovelace');
    expect(args['clientEmail']).toBe('ada@example.com');
    expect(args['clientPhone']).toBe('+336');
    expect(args['beneficiaryName']).toBe('Ben Efi');
    expect(args['beneficiaryPhone']).toBe('+221');
    expect(h.state.updates).toHaveLength(2);
    expect(h.state.updates[1]?.metadata?.['assignedProviderExternalEmailStatus']).toBe('sent');
    expect(h.state.updates[0]?.metadata?.['assignedProviderId']).toBeUndefined();
    expect(h.state.updates[0]?.providerId).toBe('');
  });

  it('retombe sur les libellés par défaut quand la réservation est vide', async () => {
    useBooking({}, ['metadata', 'appointmentDate', 'timeslot', 'recipient', 'reservationNumber', 'serviceId']);
    const res = await post(BOOKING_ID, {
      mode: 'external',
      providerEmail: 'ext@example.com',
    });
    expect(res.status).toBe(200);
    const args = emailArg();
    expect(args['serviceName']).toBe('Service');
    expect(args['reservationNumber']).toBe(BOOKING_ID);
    expect(args).not.toHaveProperty('providerName');
    expect(args).not.toHaveProperty('appointmentDate');
    expect(args).not.toHaveProperty('appointmentTime');
    expect(args).not.toHaveProperty('clientName');
    expect(args).not.toHaveProperty('clientEmail');
    expect(args).not.toHaveProperty('clientPhone');
    expect(args).not.toHaveProperty('beneficiaryName');
    expect(args).not.toHaveProperty('beneficiaryPhone');
    expect(h.state.updates[0]?.metadata?.['sharedElements']).toEqual({
      clientInfo: true,
      beneficiaryInfo: true,
      serviceDetails: true,
      paymentInfo: false,
      appointmentInfo: true,
      additionalOptions: true,
    });
  });

  it('dérive l’heure d’une date texte et marque l’email failed', async () => {
    useBooking(
      {
        appointmentDate: '2026-06-15T12:00:00.000Z',
        serviceId: 'svc-9',
        metadata: {
          clientName: 'Seul',
          beneficiaryFirstName: 'Bo',
          beneficiaryLastName: 'Na',
          beneficiaryPhone: '+1',
        },
      },
      ['timeslot', 'recipient', 'reservationNumber'],
    );
    h.sendEmail.mockResolvedValueOnce(false);
    const res = await post(BOOKING_ID, {
      mode: 'external',
      providerEmail: 'ext@example.com',
    });
    expect(res.status).toBe(200);
    const args = emailArg();
    expect(args['serviceName']).toBe('svc-9');
    expect(args['reservationNumber']).toBe(BOOKING_ID);
    expect(args['clientName']).toBe('Seul');
    expect(args['beneficiaryName']).toBe('Bo Na');
    expect(args['beneficiaryPhone']).toBe('+1');
    expect(args['appointmentTime']).toEqual(expect.stringMatching(/\d{2}:\d{2}/));
    expect(args['appointmentDate']).toEqual(expect.stringContaining('2026'));
    expect(args).not.toHaveProperty('clientEmail');
    expect(h.state.updates[1]?.metadata?.['assignedProviderExternalEmailStatus']).toBe('failed');
  });

  it('compose les noms partiels (nom seul, puis prénom seul)', async () => {
    useBooking({
      recipient: { lastName: 'Efi' },
      metadata: { clientLastName: 'Lov', serviceLabel: 'Label', beneficiaryPhone: '+9' },
    });
    await post(BOOKING_ID, { mode: 'external', providerEmail: 'ext@example.com', sendEmail: true });
    let args = emailArg();
    expect(args['clientName']).toBe('Lov');
    expect(args['beneficiaryName']).toBe('Efi');
    expect(args['beneficiaryPhone']).toBe('+9');
    expect(args['serviceName']).toBe('Label');
    expect(args['appointmentTime']).toBe('10:00');
    expect(args).not.toHaveProperty('clientEmail');

    h.sendEmail.mockClear();
    h.state.updates.length = 0;
    useBooking({
      timeslot: '08:15',
      recipient: { firstName: 'Ben', phone: '+3' },
      metadata: { clientFirstName: 'Ada', serviceLabel: 'Label' },
    });
    await post(BOOKING_ID, { mode: 'external', providerEmail: 'ext@example.com' });
    args = emailArg();
    expect(args['clientName']).toBe('Ada');
    expect(args['beneficiaryName']).toBe('Ben');
    expect(args['beneficiaryPhone']).toBe('+3');
    expect(args['appointmentTime']).toBe('08:15');
  });

  it('n’envoie pas d’email si sendEmail est false et conserve l’historique', async () => {
    useBooking({
      metadata: {
        assignedProviderExternalEmailSentAt: 'yesterday',
        clientFirstName: 'Ada',
      },
    });
    const res = await post(BOOKING_ID, {
      mode: 'external',
      providerEmail: 'ext@example.com',
      sendEmail: false,
    });
    expect(res.status).toBe(200);
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(h.state.updates).toHaveLength(1);
    expect(h.state.updates[0]?.metadata?.['assignedProviderExternalEmailSentAt']).toBe('yesterday');
  });

  it('reste en succès si l’envoi d’email lève une exception', async () => {
    h.sendEmail.mockRejectedValueOnce(new Error('smtp down'));
    const res = await post(BOOKING_ID, {
      mode: 'external',
      providerEmail: 'ext@example.com',
      providerName: 'Ext',
    });
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
    expect(h.state.updates).toHaveLength(1);
  });
});

describe('POST assign-provider — erreurs', () => {
  it('répond 404 si la réservation est introuvable', async () => {
    h.getBookingById.mockRejectedValueOnce(new Error('Réservation non trouvée'));
    const res = await post(BOOKING_ID, { mode: 'registered', providerId: 'prov-1' });
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('Réservation non trouvée');
  });

  it('répond 500 pour une erreur générique, une valeur non Error, ou des params rejetés', async () => {
    h.getBookingById.mockRejectedValueOnce(new Error('db'));
    expect((await post(BOOKING_ID, { mode: 'registered', providerId: 'prov-1' })).status).toBe(500);

    h.getBookingById.mockRejectedValueOnce('boom');
    expect((await post(BOOKING_ID, { mode: 'registered', providerId: 'prov-1' })).status).toBe(500);

    h.getBookingById.mockResolvedValueOnce(null);
    expect((await post(BOOKING_ID, { mode: 'registered', providerId: 'prov-1' })).status).toBe(500);

    const rejected = await post(
      BOOKING_ID,
      { mode: 'registered', providerId: 'prov-1' },
      rejectedParams('params illisibles'),
    );
    expect(rejected.status).toBe(500);
    expect((await rejected.json()).error).toBe("Erreur lors de l'attribution du prestataire");
  });

  it('journalise un id inconnu si la résolution des params échoue sur la réservation absente', async () => {
    const res = await post(
      BOOKING_ID,
      { mode: 'registered', providerId: 'prov-1' },
      rejectedParams('Réservation non trouvée'),
    );
    expect(res.status).toBe(404);
  });
});

describe('DELETE assign-provider', () => {
  it.each([
    ['session nulle', null],
    ['sans utilisateur', {}],
    ['sans id', { user: { roles: [ROLES.ADMIN] } }],
  ])('répond 401 si %s', async (_label, session) => {
    h.auth.mockResolvedValue(session);
    expect((await del(BOOKING_ID)).status).toBe(401);
  });

  it('un superadmin retire le prestataire, un client non', async () => {
    h.auth.mockResolvedValue({ user: { id: 'sa-1', roles: [ROLES.SUPERADMIN] } });
    const ok = await del(BOOKING_ID);
    const body = await ok.json();
    expect(ok.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.message).toBe('Prestataire retiré avec succès');
    expect(h.state.updates[0]?.providerId).toBe('');
    expect(h.state.updates[0]?.metadata?.['assignedProviderType']).toBeUndefined();
    expect(h.state.updates[0]?.metadata?.['clientFirstName']).toBe('Ada');
    expect(body.booking.appointmentDate).toBe(true);

    h.auth.mockResolvedValue({ user: { id: 'c-1', roles: [ROLES.CUSTOMER] } });
    const denied = await del(BOOKING_ID);
    expect(denied.status).toBe(403);
    expect((await denied.json()).error).toContain('retirer');

    h.auth.mockResolvedValue({ user: { id: 'naked' } });
    expect((await del(BOOKING_ID)).status).toBe(403);
  });

  it('refuse un id invalide et une réservation absente', async () => {
    expect((await del('nope')).status).toBe(400);
    h.getBookingById.mockResolvedValueOnce(null);
    const missing = await del(BOOKING_ID);
    expect(missing.status).toBe(404);
    expect((await missing.json()).error).toBe('Réservation non trouvée');
  });

  it('retire le prestataire même sans métadonnées ni date', async () => {
    useBooking({ metadata: null }, ['appointmentDate']);
    const res = await del(BOOKING_ID);
    expect(res.status).toBe(200);
    expect(h.state.updates[0]?.providerId).toBe('');
    expect((await res.json()).booking.appointmentDate).toBeUndefined();
  });

  it('répond 500 si l’écriture échoue ou si les params sont illisibles', async () => {
    h.updateBooking.mockRejectedValueOnce(new Error('write failed'));
    expect((await del(BOOKING_ID)).status).toBe(500);

    const rejected = await del(BOOKING_ID, rejectedParams('params illisibles'));
    expect(rejected.status).toBe(500);
    expect((await rejected.json()).error).toBe('Erreur lors de la suppression du prestataire');
  });
});
