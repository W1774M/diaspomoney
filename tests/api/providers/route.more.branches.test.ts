// @vitest-environment node
/**
 * Branches encore ouvertes de GET/POST /api/providers.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const ADMIN_ID = '507f1f77bcf86cd799439011';
const PORTFOLIO_ID = '507f191e810c19729de860ea';

const gate = vi.hoisted(() => ({
  filters: null as Record<string, unknown> | null,
  parsedBody: null as Record<string, unknown> | null,
  constants: null as Record<string, unknown> | null,
}));

const doubles = vi.hoisted(() => {
  const filters: Record<string, unknown> = {};
  const sort: Record<string, 1 | -1> = {};
  const pagination: { limit?: number; page?: number; offset?: number } = {
    limit: 20,
    page: 1,
    offset: 0,
  };
  const instances: Array<{ page: ReturnType<typeof vi.fn> }> = [];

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

  const countDocuments = vi.fn(async (_query: Record<string, unknown>) => 1);
  const findOne = vi.fn(async (_query: { _id?: unknown }) => ({
    roles: ['PROVIDER'],
    status: 'ACTIVE',
    _id: { toString: () => 'sample' },
  }));
  const findWithPagination = vi.fn(
    async (_query: Record<string, unknown>, _options: Record<string, unknown>) => ({
      data: [] as unknown[],
      total: 0,
    }),
  );
  const findById = vi.fn(async (_id: string) => null as Record<string, unknown> | null);
  const getUsers = vi.fn(async (_filters: Record<string, unknown>) => ({
    data: [] as unknown,
    total: 0,
  }));
  const updateUserProfile = vi.fn(
    async (_id: string, _data: Record<string, unknown>) => ({
      id: 'u1',
      email: 'u1@example.com',
      name: 'Un',
      roles: ['PROVIDER'],
      status: 'ACTIVE',
    }),
  );
  const mapProviderToResponse = vi.fn((source: Record<string, unknown>) => ({
    id: String(source['id'] ?? source['email'] ?? 'mapped'),
    _id: String(source['_id'] ?? source['id'] ?? 'mapped'),
    email: String(source['email'] ?? 'mapped@example.com'),
    name: 'Mappe',
    roles: ['PROVIDER'],
    status: 'ACTIVE',
    rating: 4,
    type: 'INDIVIDUAL',
    services: [] as unknown[],
  }));

  return {
    filters,
    sort,
    pagination,
    instances,
    ProviderQueryBuilder,
    countDocuments,
    findOne,
    findWithPagination,
    findById,
    getUsers,
    updateUserProfile,
    mapProviderToResponse,
  };
});

vi.mock('@/lib/constants/index', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/constants/index')>();
  const providerConstants: Record<string, unknown> = { ...actual.PROVIDER_CONSTANTS };
  gate.constants = providerConstants;
  return { ...actual, PROVIDER_CONSTANTS: providerConstants };
});

vi.mock('@/lib/api/error-handler', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/error-handler')>();
  return {
    ...actual,
    validateQuery: (
      params: URLSearchParams,
      schema: { parse: (data: unknown) => unknown },
    ) => {
      if (gate.filters) return gate.filters;
      return actual.validateQuery(params, schema);
    },
    validateBody: (body: unknown, schema: { parse: (data: unknown) => unknown }) => {
      if (gate.parsedBody) return gate.parsedBody;
      return actual.validateBody(body, schema);
    },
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
  getMongoClient: vi.fn(async () => ({
    db: () => ({
      collection: () => ({
        countDocuments: doubles.countDocuments,
        findOne: doubles.findOne,
      }),
    }),
  })),
}));
vi.mock('@/lib/mappers/provider.mapper', () => ({
  mapProviderToResponse: (source: Record<string, unknown>) => doubles.mapProviderToResponse(source),
}));
vi.mock('@/lib/logger', () => ({
  logger: {
    debug: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    error: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    info: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    warn: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
  },
  childLogger: (_ctx?: unknown) => ({
    debug: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    error: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    info: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    warn: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
  }),
}));
vi.mock('@/auth', () => ({ auth: vi.fn() }));

import { GET, POST } from '@/app/api/providers/route';
import { auth } from '@/auth';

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

function early(extra: Record<string, unknown>) {
  return {
    id: 'early',
    email: 'early@example.com',
    name: 'Early',
    documents: [],
    ...extra,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  gate.filters = null;
  gate.parsedBody = null;
  if (gate.constants) {
    gate.constants['DEFAULT_LIMIT'] = 50;
    gate.constants['DEFAULT_OFFSET'] = 0;
  }
  for (const key of Object.keys(doubles.filters)) delete doubles.filters[key];
  doubles.pagination.limit = 20;
  doubles.pagination.page = 1;
  doubles.pagination.offset = 0;
  doubles.instances.length = 0;
  doubles.countDocuments.mockResolvedValue(1);
  doubles.findOne.mockResolvedValue({
    roles: ['PROVIDER'],
    status: 'ACTIVE',
    _id: { toString: () => 'sample' },
  });
  doubles.findWithPagination.mockResolvedValue({ data: [], total: 0 });
  doubles.getUsers.mockResolvedValue({ data: [], total: 0 });
  doubles.findById.mockResolvedValue(null);
  doubles.updateUserProfile.mockResolvedValue({
    id: 'u1',
    email: 'u1@example.com',
    name: 'Un',
    roles: ['PROVIDER'],
    status: 'ACTIVE',
  });
  doubles.mapProviderToResponse.mockImplementation((source: Record<string, unknown>) => ({
    id: String(source['id'] ?? 'mapped'),
    _id: String(source['_id'] ?? source['id'] ?? 'mapped'),
    email: String(source['email'] ?? 'mapped@example.com'),
    name: 'Mappe',
    roles: ['PROVIDER'],
    status: 'ACTIVE',
    rating: 4,
    type: 'INDIVIDUAL',
    services: [],
  }));
  vi.mocked(auth).mockResolvedValue(asSession(['ADMIN']));
});

describe('branches restantes /api/providers', () => {
  it('mappe les champs vides, un statut tableau et une pagination absente', async () => {
    delete doubles.pagination.limit;
    delete doubles.pagination.page;
    delete gate.constants?.['DEFAULT_LIMIT'];
    delete gate.constants?.['DEFAULT_OFFSET'];
    const status = ['PENDING', 'ACTIVE'];
    Object.assign(status, { trim: () => 'PENDING' });
    gate.filters = { status, category: 'HEALTH', service: 'radio' };
    doubles.getUsers.mockResolvedValue({ data: { nope: true }, total: 0 });
    doubles.findWithPagination.mockResolvedValue({
      data: [
        { email: 'sparse@example.com' },
        early({ specialties: ['Médecine'], services: [{ name: 'Radio' }] }),
        early({ id: 'sans-service', category: 'HEALTH', services: null }),
        early({ id: 'texte', specialties: 'texte', services: [{}] }),
        early({ id: 'radio-id', services: [{ id: 'radio' }] }),
      ],
      total: 5,
    });
    doubles.mapProviderToResponse.mockImplementation(((source: Record<string, unknown>) => {
      if (source['email'] === 'sparse@example.com') {
        return {
          id: 'sparse-id',
          email: 'sparse@example.com',
          name: 'Sparse',
          roles: ['PROVIDER'],
          status: 'ACTIVE',
          type: '',
          rating: 0,
          services: [{ id: '', name: '', duration: 0, category: '' }],
        };
      }
      return {
        id: 'mapped',
        _id: 'mapped',
        email: 'mapped@example.com',
        name: 'Mappe',
        roles: ['PROVIDER'],
        status: 'ACTIVE',
        rating: 4,
        type: 'INDIVIDUAL',
        services: [],
      };
    }) as never);

    const response = await get();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.map((item: { id: string }) => item.id)).toEqual(
      expect.arrayContaining(['early', 'radio-id']),
    );
    expect(doubles.getUsers).toHaveBeenCalledWith(
      expect.objectContaining({ status: ['PENDING', 'ACTIVE'] }),
    );
  });

  it('retombe sur un tableau vide si la catégorie n’est pas mappée', async () => {
    gate.filters = { category: 'ZZZ' };
    doubles.findWithPagination.mockResolvedValue({
      data: [early({ id: 'inconnu', specialties: ['Médecine'] })],
      total: 1,
    });

    const response = await get();
    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual([]);
  });

  it('accepte un portefeuille CSM absent et un prestataire identifié par _id', async () => {
    vi.mocked(auth).mockResolvedValue(asSession(['CSM']));
    doubles.findOne.mockImplementation((async (query: { _id?: unknown }) => {
      if (query._id) return null;
      return { roles: ['PROVIDER'], status: 'ACTIVE' };
    }) as never);
    doubles.findWithPagination.mockResolvedValue({
      data: [{ email: 'csm@example.com' }],
      total: 1,
    });
    doubles.mapProviderToResponse.mockImplementation(((source: Record<string, unknown>) => ({
      email: String(source['email']),
      name: 'Portefeuille',
      _id: { toString: () => PORTFOLIO_ID },
      roles: ['PROVIDER'],
      status: 'ACTIVE',
    })) as never);

    const response = await get();
    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual([]);
  });

  it('promeut sans spécialité et sans compteur d’avis', async () => {
    doubles.findById.mockResolvedValue({
      id: 'u1',
      roles: ['CUSTOMER'],
      providerInfo: { specialties: ['Dermato'] },
    });
    gate.parsedBody = { userId: 'u1', rating: 4, city: 'Dakar' };
    const withExisting = await post({ userId: 'u1' });
    expect(withExisting.status).toBe(200);
    const first = doubles.updateUserProfile.mock.calls[0]?.[1] as {
      providerInfo: { specialties: string[]; reviewCount: number };
    };
    expect(first.providerInfo.specialties).toEqual(['Dermato']);
    expect(first.providerInfo.reviewCount).toBe(0);

    doubles.findById.mockResolvedValue({ id: 'u2', roles: [], providerInfo: {} });
    gate.parsedBody = { userId: 'u2' };
    const bare = await post({ userId: 'u2' });
    expect(bare.status).toBe(200);
    const second = doubles.updateUserProfile.mock.calls[1]?.[1] as {
      specialties?: string[];
      providerInfo: { specialties: string[] };
    };
    expect(second.providerInfo.specialties).toEqual([]);
    expect((await bare.json()).data.specialties).toEqual([]);

    doubles.findById.mockResolvedValue({ id: 'u3', roles: 'CUSTOMER', providerInfo: {} });
    gate.parsedBody = { userId: 'u3', specialities: [] };
    const empty = await post({});
    expect(empty.status).toBe(200);
    const third = doubles.updateUserProfile.mock.calls[2]?.[1] as { specialty?: string };
    expect(third.specialty).toBeUndefined();
  });
});
