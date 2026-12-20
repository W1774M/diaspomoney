/**
 * Branches encore ouvertes de GET/POST /api/complaints.
 * Le builder, le périmètre et handleApiRoute restent réels.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const USER_ID = 'user-123';
const CSM_ID = '507f1f77bcf86cd7994390aa';
const PROVIDER_ID = '507f1f77bcf86cd799439011';
const BOOKING_ID = '507f1f77bcf86cd799439012';

const ctl = vi.hoisted(() => ({
  pagination: 'full' as 'full' | 'missing',
}));

const h = vi.hoisted(() => ({
  auth: vi.fn(async (): Promise<unknown> => ({ user: { id: USER_ID, roles: ['CUSTOMER'] } })),
  findOne: vi.fn(
    async (
      _filter: Record<string, unknown>,
      _options?: Record<string, unknown>,
    ): Promise<Record<string, unknown> | null> => null,
  ),
  findComplaints: vi.fn(
    async (_filters: Record<string, unknown>, _options: Record<string, unknown>) => ({
      data: [{ id: 'c1' }] as unknown[],
      total: 1,
    }),
  ),
  createComplaint: vi.fn(
    async (
      _data: Record<string, unknown>,
    ): Promise<{
      success: boolean;
      complaintId?: string;
      error?: string;
      notificationSent?: boolean;
      emailSent?: boolean;
    }> => ({
      success: true,
      complaintId: 'c1',
      notificationSent: true,
      emailSent: true,
    }),
  ),
  getComplaintById: vi.fn(async (_id: string) => ({ id: 'c1', title: 'Retard de soin' }) as { id: string; title?: string } | null),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/lib/database/mongodb', () => ({
  getMongoClient: async () => ({
    db: () => ({
      collection: () => ({
        findOne: (filter: Record<string, unknown>, options?: Record<string, unknown>) =>
          h.findOne(filter, options),
      }),
    }),
  }),
}));
vi.mock('@/repositories', () => ({
  getComplaintRepository: () => ({
    findComplaintsWithFilters: (filters: Record<string, unknown>, options: Record<string, unknown>) =>
      h.findComplaints(filters, options),
  }),
}));
vi.mock('@/facades', () => ({
  complaintFacade: {
    createComplaint: (data: Record<string, unknown>) => h.createComplaint(data),
  },
}));
vi.mock('@/services/complaint/complaint.service', () => ({
  complaintService: {
    getComplaintById: (id: string) => h.getComplaintById(id),
  },
}));
vi.mock('@/builders', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/builders')>();

  class TestComplaintQueryBuilder extends actual.ComplaintQueryBuilder {
    override build() {
      const query = super.build();
      if (ctl.pagination === 'missing') {
        return { filters: query.filters, sort: query.sort, pagination: {} };
      }
      return query;
    }
  }

  return { ...actual, ComplaintQueryBuilder: TestComplaintQueryBuilder };
});

import { GET, POST } from '@/app/api/complaints/route';

const complaintBody = {
  title: 'Retard de soin',
  type: 'DELAY',
  priority: 'HIGH',
  description: 'Le rendez-vous a été annulé sans prévenir.',
  provider: PROVIDER_ID,
  bookingId: BOOKING_ID,
};

function get(query = '') {
  return GET(new NextRequest(`http://localhost:3000/api/complaints${query}`));
}

function post(body: Record<string, unknown>) {
  return POST(
    new NextRequest('http://localhost:3000/api/complaints', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

function lastFilters(): Record<string, unknown> {
  const filters = h.findComplaints.mock.calls.at(-1)?.[0];
  if (!filters) throw new Error('filtres absents');
  return filters;
}

function lastOptions(): Record<string, unknown> {
  const options = h.findComplaints.mock.calls.at(-1)?.[1];
  if (!options) throw new Error('options absentes');
  return options;
}

function sentComplaint(): Record<string, unknown> {
  const data = h.createComplaint.mock.calls.at(-1)?.[0];
  if (!data) throw new Error('facade non appelée');
  return data;
}

beforeEach(() => {
  ctl.pagination = 'full';
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { id: USER_ID, roles: ['CUSTOMER'] } });
  h.findOne.mockResolvedValue(null);
  h.findComplaints.mockResolvedValue({ data: [{ id: 'c1' }], total: 1 });
  h.createComplaint.mockResolvedValue({
    success: true,
    complaintId: 'c1',
    notificationSent: true,
    emailSent: true,
  });
  h.getComplaintById.mockResolvedValue({ id: 'c1', title: 'Retard de soin' });
});

describe('GET /api/complaints — session', () => {
  it.each([
    ['session absente', null],
    ['sans utilisateur', {}],
    ['sans identifiant', { user: { roles: ['CUSTOMER'] } }],
    ['identifiant vide', { user: { id: '' } }],
  ])('répond 401 si %s', async (_label, session) => {
    h.auth.mockResolvedValue(session);
    const res = await get();
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('Non autorisé');
    expect(h.findComplaints).not.toHaveBeenCalled();
  });
});

describe('GET /api/complaints — filtres et pagination', () => {
  it('applique le tri, la page par défaut et le périmètre personnel', async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, data: [{ id: 'c1' }] });
    expect(lastFilters()['userId']).toBe(USER_ID);
    expect(lastOptions()['limit']).toBe(50);
    expect(lastOptions()['page']).toBe(1);
    expect(lastOptions()['offset']).toBe(0);
    expect((lastOptions()['sort'] as Record<string, number>)['createdAt']).toBe(-1);
  });

  it.each([
    ['quality', 'SERVICE_QUALITY'],
    ['delay', 'OTHER'],
    ['billing', 'BILLING'],
    ['communication', 'OTHER'],
    ['inconnu', 'OTHER'],
  ])('mappe le type %s vers %s', async (raw, mapped) => {
    await get(`?type=${raw}`);
    expect(lastFilters()['type']).toBe(mapped);
  });

  it.each([
    ['HIGH', 'high'],
    ['medium', 'medium'],
    ['low', 'low'],
    ['bizarre', 'medium'],
  ])('mappe la priorité %s vers %s', async (raw, mapped) => {
    await get(`?priority=${raw}`);
    expect(lastFilters()['priority']).toBe(mapped);
  });

  it('filtre provider, rendez-vous et statut pour un client', async () => {
    await get('?provider=prov-1&appointmentId=apt-1&status=OPEN');
    expect(lastFilters()['provider']).toBe('prov-1');
    expect(lastFilters()['appointmentId']).toBe('apt-1');
    expect(lastFilters()['status']).toBe('OPEN');
    expect(lastFilters()['userId']).toBe(USER_ID);
  });

  it('calcule la page depuis limit et offset', async () => {
    await get('?limit=10&offset=20');
    expect(lastOptions()['limit']).toBe(10);
    expect(lastOptions()['page']).toBe(3);
    expect(lastOptions()['offset']).toBe(20);
  });

  it('utilise la limite seule', async () => {
    await get('?limit=10');
    expect(lastOptions()['limit']).toBe(10);
    expect(lastOptions()['page']).toBe(1);
    expect(lastOptions()['offset']).toBe(0);
  });

  it('utilise l’offset seul', async () => {
    await get('?offset=100');
    expect(lastOptions()['limit']).toBe(50);
    expect(lastOptions()['page']).toBe(3);
    expect(lastOptions()['offset']).toBe(100);
  });

  it('retombe sur limit 50 et page 1 si le builder omet la pagination', async () => {
    ctl.pagination = 'missing';
    await get('?limit=10&offset=20');
    expect(lastOptions()['limit']).toBe(50);
    expect(lastOptions()['page']).toBe(1);
    expect(lastOptions()['offset']).toBe(0);
  });
});

describe('GET /api/complaints — portefeuille CSM', () => {
  beforeEach(() => {
    h.auth.mockResolvedValue({ user: { id: CSM_ID, roles: ['CSM'] } });
  });

  it.each([
    ['document absent', null],
    ['champ absent', {}],
    ['champ nul', { csmPortfolioProviderIds: null }],
    ['liste vide', { csmPortfolioProviderIds: [] as string[] }],
  ])('renvoie une page vide si le portefeuille est %s', async (_label, doc) => {
    h.findOne.mockResolvedValue(doc);
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      success: true,
      data: [],
      pagination: { page: 1, limit: 50, total: 0 },
    });
    expect(h.findComplaints).not.toHaveBeenCalled();
  });

  it('refuse un provider hors portefeuille', async () => {
    h.findOne.mockResolvedValue({ csmPortfolioProviderIds: ['prov-a'] });
    const res = await get('?provider=prov-b');
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual([]);
    expect(h.findComplaints).not.toHaveBeenCalled();
  });

  it('restreint au provider demandé s’il est dans le portefeuille', async () => {
    h.findOne.mockResolvedValue({ csmPortfolioProviderIds: ['prov-a', 'prov-b'] });
    await get('?provider=prov-a');
    expect(lastFilters()['provider']).toEqual({ $in: ['prov-a'] });
    expect(lastFilters()['userId']).toBeUndefined();
  });

  it('prend tout le portefeuille quand aucun provider n’est demandé', async () => {
    h.findOne.mockResolvedValue({ csmPortfolioProviderIds: ['prov-a', 'prov-b'] });
    await get();
    expect(lastFilters()['provider']).toEqual({ $in: ['prov-a', 'prov-b'] });
  });
});

describe('POST /api/complaints', () => {
  it.each([
    ['session absente', null],
    ['sans utilisateur', {}],
    ['sans identifiant', { user: { roles: ['CUSTOMER'] } }],
    ['identifiant vide', { user: { id: '', roles: ['CUSTOMER'] } }],
  ])('répond 401 si %s', async (_label, session) => {
    h.auth.mockResolvedValue(session);
    const res = await post(complaintBody);
    expect(res.status).toBe(401);
    expect(h.createComplaint).not.toHaveBeenCalled();
  });

  it('active les notifications par défaut et complète les drapeaux manquants', async () => {
    h.createComplaint.mockResolvedValueOnce({
      success: true,
      complaintId: 'c1',
      notificationSent: true,
    } as never);
    const res = await post(complaintBody);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toMatchObject({
      success: true,
      message: 'Réclamation créée avec succès',
      data: { id: 'c1' },
      metadata: { notificationSent: true, emailSent: false },
    });
    const sent = sentComplaint();
    expect(sent['userId']).toBe(USER_ID);
    expect(sent['sendNotification']).toBe(true);
    expect(sent['notifyProvider']).toBe(true);
    expect(sent['sendEmail']).toBe(true);
    expect(sent['recipientEmail']).toBeUndefined();
  });

  it('respecte les drapeaux explicites et le destinataire', async () => {
    h.createComplaint.mockResolvedValueOnce({
      success: true,
      complaintId: 'c1',
      notificationSent: false,
      emailSent: false,
    });
    const res = await post({
      ...complaintBody,
      sendNotification: false,
      notifyProvider: false,
      sendEmail: false,
      recipientEmail: 'ada@test.fr',
    });
    expect(res.status).toBe(200);
    expect((await res.json()).metadata).toEqual({ notificationSent: false, emailSent: false });
    const sent = sentComplaint();
    expect(sent['sendNotification']).toBe(false);
    expect(sent['notifyProvider']).toBe(false);
    expect(sent['sendEmail']).toBe(false);
    expect(sent['recipientEmail']).toBe('ada@test.fr');
  });

  it('propage le message métier quand la création échoue', async () => {
    h.createComplaint.mockResolvedValueOnce({ success: false, error: 'Refus métier' } as never);
    const res = await post(complaintBody);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Refus métier');
    expect(h.getComplaintById).not.toHaveBeenCalled();
  });

  it('utilise le message par défaut si l’échec n’a pas de détail', async () => {
    h.createComplaint.mockResolvedValueOnce({ success: false, error: '' } as never);
    const res = await post(complaintBody);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Erreur lors de la création de la réclamation');
  });

  it('refuse une création annoncée sans identifiant', async () => {
    h.createComplaint.mockResolvedValueOnce({ success: true } as never);
    const res = await post(complaintBody);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Erreur lors de la création de la réclamation');
    expect(h.getComplaintById).not.toHaveBeenCalled();
  });

  it('répond 404 si la réclamation créée est introuvable', async () => {
    h.createComplaint.mockResolvedValueOnce({ success: true, complaintId: 'c1' } as never);
    h.getComplaintById.mockResolvedValueOnce(null);
    const res = await post(complaintBody);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('Ressource non trouvée');
  });
});
