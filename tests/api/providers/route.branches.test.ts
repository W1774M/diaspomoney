/**
 * Branches restantes de GET/POST /api/providers : portefeuille CSM, repli service, filtres.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { ObjectId } from 'mongodb';

const doubles = vi.hoisted(() => {
  const filters: Record<string, unknown> = {};
  const sort: Record<string, 1 | -1> = {};
  const pagination: { limit?: number; page?: number; offset?: number } = {
    limit: 20,
    page: 1,
    offset: 0,
  };
  const instances: Array<{
    providers: ReturnType<typeof vi.fn>;
    byStatus: ReturnType<typeof vi.fn>;
    byCity: ReturnType<typeof vi.fn>;
    withMinRating: ReturnType<typeof vi.fn>;
    page: ReturnType<typeof vi.fn>;
  }> = [];

  class ProviderQueryBuilder {
    providers = vi.fn(() => this);
    byStatus = vi.fn(() => this);
    byCity = vi.fn(() => this);
    withMinRating = vi.fn(() => this);
    page = vi.fn(() => this);
    getFilters() {
      return filters;
    }
    getSort() {
      return sort;
    }
    getPagination() {
      return pagination;
    }
    constructor() {
      instances.push(this);
    }
  }

  const countDocuments = vi.fn(async () => 3);
  const findOne = vi.fn();
  const collection = vi.fn(() => ({ countDocuments, findOne }));
  const getMongoClient = vi.fn(async () => ({ db: () => ({ collection }) }));
  const findWithPagination = vi.fn();
  const findById = vi.fn();
  const getUsers = vi.fn();
  const updateUserProfile = vi.fn();
  const mapProviderToResponse = vi.fn();

  return {
    filters,
    sort,
    pagination,
    instances,
    ProviderQueryBuilder,
    countDocuments,
    findOne,
    getMongoClient,
    findWithPagination,
    findById,
    getUsers,
    updateUserProfile,
    mapProviderToResponse,
  };
});

vi.mock('@/builders', () => ({
  ProviderQueryBuilder: doubles.ProviderQueryBuilder,
}));
vi.mock('@/repositories', () => ({
  getUserRepository: () => ({
    findWithPagination: doubles.findWithPagination,
    findById: doubles.findById,
  }),
}));
vi.mock('@/services/user/user.service', () => ({
  userService: {
    getUsers: doubles.getUsers,
    updateUserProfile: doubles.updateUserProfile,
  },
}));
vi.mock('@/lib/database/mongodb', () => ({
  getMongoClient: doubles.getMongoClient,
}));
vi.mock('@/lib/mappers/provider.mapper', () => ({
  mapProviderToResponse: doubles.mapProviderToResponse,
}));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
  childLogger: () => ({ debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() }),
}));
vi.mock('@/auth', () => ({ auth: vi.fn() }));

import { GET, POST } from '@/app/api/providers/route';
import { auth } from '@/auth';

const ADMIN_ID = '507f1f77bcf86cd799439011';
const PORTFOLIO_ID = '507f191e810c19729de860ea';

function asSession(roles: string[], id = ADMIN_ID) {
  return { user: { id, email: 'admin@example.com', roles } } as never;
}

function get(query = '') {
  return GET(new NextRequest(`http://localhost/api/providers${query}`));
}

function post(body: unknown) {
  return POST(
    new NextRequest('http://localhost/api/providers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

function mappedFrom(source: Record<string, unknown>) {
  return {
    id: String(source['id'] ?? source['_id'] ?? 'mapped'),
    _id: String(source['_id'] ?? source['id'] ?? 'mapped'),
    email: String(source['email'] ?? 'mapped@example.com'),
    name: String(source['name'] ?? 'Mappe'),
    firstName: source['firstName'],
    lastName: source['lastName'],
    phone: source['phone'],
    roles: source['roles'] ?? ['PROVIDER'],
    status: source['status'] ?? 'ACTIVE',
    specialty: source['specialty'],
    specialties: source['specialties'],
    rating: source['rating'],
    reviewCount: source['reviewCount'],
    type: source['type'],
    services: source['services'],
    city: source['city'],
    address: source['address'],
    company: source['company'],
    createdAt: source['createdAt'],
    updatedAt: source['updatedAt'],
  };
}

describe('branches /api/providers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(doubles.filters)) delete doubles.filters[key];
    for (const key of Object.keys(doubles.sort)) delete doubles.sort[key];
    doubles.pagination.limit = 20;
    doubles.pagination.page = 1;
    doubles.pagination.offset = 0;
    doubles.instances.length = 0;
    doubles.countDocuments.mockResolvedValue(3);
    doubles.findOne.mockResolvedValue({
      roles: ['PROVIDER'],
      status: 'ACTIVE',
      _id: { toString: () => 'sample' },
    });
    doubles.getMongoClient.mockImplementation((async () => ({
      db: () => ({ collection: () => ({ countDocuments: doubles.countDocuments, findOne: doubles.findOne }) }),
    })) as never);
    doubles.findWithPagination.mockResolvedValue({ data: [], total: 0 });
    doubles.getUsers.mockResolvedValue({ data: [], total: 0, limit: 20, offset: 0, page: 1 });
    doubles.mapProviderToResponse.mockImplementation(mappedFrom);
    vi.mocked(auth).mockResolvedValue(asSession(['ADMIN']));
  });

  it('refuse un visiteur et un rôle hors admin', async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as never);
    expect((await get()).status).toBe(401);

    vi.mocked(auth).mockResolvedValueOnce(asSession(['CUSTOMER']));
    expect((await get()).status).toBe(403);
  });

  it('liste en admin : statut ALL, tri, ville et repli sur le service', async () => {
    doubles.sort['name'] = 1;
    delete doubles.pagination.offset;
    doubles.findWithPagination.mockResolvedValueOnce({ data: null, total: 0 });
    doubles.getUsers.mockResolvedValueOnce({
      data: [
        {
          id: 'deja',
          email: 'deja@example.com',
          name: 'Déjà',
          documents: [],
          category: 'HEALTH',
          city: 'Paris',
          rating: 4.5,
          specialties: ['Medecine'],
          services: ['Radio', { name: 'Écho' }, { id: 'irm' }],
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
      page: 1,
    });

    const response = await get('?status=ALL&city=paris&minRating=4&specialty=medecine&service=radio&category=HEALTH');
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data).toHaveLength(1);
    expect(body.data[0].id).toBe('deja');
    const builder = doubles.instances.at(-1);
    expect(builder?.byStatus).not.toHaveBeenCalled();
    expect(builder?.byCity).toHaveBeenCalledWith('paris');
    expect(builder?.withMinRating).toHaveBeenCalledWith(4);
  });

  it('mappe un document brut, ignore un mapping cassé et filtre les autres', async () => {
    doubles.findWithPagination.mockResolvedValueOnce({
      data: [
        {
          _id: 'brut',
          email: 'brut@example.com',
          type: ['INSTITUTION'],
          services: [{ id: 's1', name: 'Suivi', description: 'long', price: 12, duration: 20, category: 'HEALTH' }],
          category: 'OTHER',
          city: 12,
          rating: 'haute',
          specialties: ['Dentisterie'],
          createdAt: '2026-01-02',
        },
        { email: 'casse@example.com' },
        {
          id: 'edu',
          email: 'edu@example.com',
          name: 'Edu',
          documents: [],
          category: 'HEALTH',
          specialities: ['Formation'],
          city: 'Lyon',
          rating: 5,
          services: [{ id: 'cours' }],
        },
        {
          id: 'vide',
          email: 'vide@example.com',
          name: 'Vide',
          documents: [],
        },
      ],
      total: 4,
    });
    doubles.mapProviderToResponse.mockImplementation((source: Record<string, unknown>) => {
      if (source['email'] === 'casse@example.com') throw new Error('mapping');
      return mappedFrom(source);
    });

    const response = await get('?category=HEALTH&city=lyon&specialty=formation&service=cours&minRating=4');
    const body = await response.json();

    expect(response.status).toBe(200);
    const ids = body.data.map((item: { id: string }) => item.id);
    expect(ids).toContain('edu');
    expect(ids).not.toContain('casse@example.com');
  });

  it('restreint un CSM à son portefeuille et laisse passer un portefeuille vide', async () => {
    doubles.findOne.mockImplementation(async (query: { _id?: unknown }) => {
      if (query?._id) return { csmPortfolioProviderIds: [PORTFOLIO_ID] };
      return { roles: ['PROVIDER'], status: 'ACTIVE' };
    });
    vi.mocked(auth).mockResolvedValue(asSession(['CSM'], ADMIN_ID));
    doubles.findWithPagination.mockResolvedValue({
      data: [
        { id: PORTFOLIO_ID, email: 'p@example.com', name: 'Portefeuille', documents: [], category: 'HEALTH' },
        { id: 'hors', email: 'h@example.com', name: 'Hors', documents: [] },
      ],
      total: 2,
    });

    const kept = await get();
    const keptBody = await kept.json();
    expect(keptBody.data.map((item: { id: string }) => item.id)).toEqual([PORTFOLIO_ID]);
    expect(String(new ObjectId(PORTFOLIO_ID))).toBe(PORTFOLIO_ID);

    delete doubles.filters['_id'];
    doubles.findOne.mockImplementation(async (query: { _id?: unknown }) => {
      if (query?._id) return { csmPortfolioProviderIds: [] };
      return null;
    });
    const open = await get('?status=active');
    const openBody = await open.json();
    expect(openBody.data).toEqual([]);
  });

  it('encaisse un échec Mongo de debug et un statut tableau pour le service', async () => {
    doubles.getMongoClient.mockRejectedValueOnce(new Error('mongo down'));
    doubles.findWithPagination.mockResolvedValueOnce({ data: [], total: 0 });
    const broken = await get();
    expect(broken.status).toBe(200);

    doubles.findWithPagination.mockResolvedValueOnce({
      data: [{ id: 's', email: 's@ex.fr', name: 'S', documents: [], rating: 1 }],
      total: 1,
    });
    const listed = await get('?minRating=0&status=PENDING');
    expect(listed.status).toBe(200);
    expect((await listed.json()).data).toHaveLength(1);
  });

  it('promeut un utilisateur, y compris déjà prestataire, et signale les échecs', async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as never);
    expect((await post({ userId: 'u', specialities: ['A'] })).status).toBe(401);

    doubles.findById.mockResolvedValueOnce(null);
    expect((await post({ userId: 'absent', specialities: ['A'] })).status).toBe(404);

    expect((await post({ userId: 'u' })).status).toBe(400);

    doubles.findById.mockResolvedValueOnce({
      id: 'u1',
      roles: 'CUSTOMER',
      providerInfo: { type: 'INSTITUTION', isVerified: true, reviewCount: 2, professionalAddress: { street: '1' }, category: 'EDU', rating: 3 },
      metadata: { origin: 'import' },
    });
    doubles.updateUserProfile.mockResolvedValueOnce({
      id: 'u1',
      email: 'u1@example.com',
      name: 'Un',
      roles: 'CUSTOMER',
      status: 'ACTIVE',
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-02-01'),
    });
    const created = await post({
      userId: 'u1',
      specialities: ['Pédiatrie', 'Cardio'],
      category: 'HEALTH',
      city: 'Dakar',
      rating: 4,
      services: ['consult'],
    });
    const createdBody = await created.json();
    expect(created.status).toBe(200);
    expect(createdBody.data.roles).toEqual(['CUSTOMER']);
    expect(createdBody.data.city).toBe('Dakar');
    expect(createdBody.data.rating).toBe(4);
    const update = doubles.updateUserProfile.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(update['roles']).toEqual(['CUSTOMER', 'PROVIDER']);
    expect(update['specialty']).toBe('Pédiatrie');
    expect((update['providerInfo'] as { type: string }).type).toBe('INSTITUTION');

    doubles.findById.mockResolvedValueOnce({ id: 'u2', roles: ['provider'], providerInfo: {} });
    doubles.updateUserProfile.mockResolvedValueOnce({
      id: 'u2',
      email: 'u2@example.com',
      name: 'Deux',
      roles: ['PROVIDER'],
      status: 'ACTIVE',
    });
    const again = await post({ userId: 'u2', specialities: ['Dermato'] });
    expect(again.status).toBe(200);
    const second = doubles.updateUserProfile.mock.calls[1]?.[1] as Record<string, unknown>;
    expect(second['roles']).toBeUndefined();
    expect((second['providerInfo'] as { rating: number }).rating).toBeUndefined();

    doubles.findById.mockResolvedValueOnce({ id: 'u3' });
    doubles.updateUserProfile.mockResolvedValueOnce(null);
    expect((await post({ userId: 'u3', specialities: ['A'] })).status).toBe(500);
  });
});
