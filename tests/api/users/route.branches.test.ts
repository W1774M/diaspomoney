// @vitest-environment node
/**
 * Branches encore ouvertes de GET/POST /api/users.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const gate = vi.hoisted(() => ({
  parsedBody: null as Record<string, unknown> | null,
  errors: [] as unknown[],
}));

const h = vi.hoisted(() => ({
  auth: vi.fn(async (): Promise<unknown> => ({
    user: { id: 'admin-1', email: 'admin@example.com', roles: ['ADMIN'] },
  })),
  getUsers: vi.fn(
    async (_filters: Record<string, unknown>, _pagination: Record<string, unknown>) => ({
      success: true,
      data: [] as unknown[],
      pagination: { page: 1, limit: 20, total: 1 },
    }),
  ),
  execute: vi.fn(async (_data: Record<string, unknown>) => ({
    success: true,
    user: {
      id: '123',
      email: 'x@example.com',
      name: 'X',
      roles: ['CUSTOMER'],
      status: 'PENDING',
    },
    message: 'ok',
  })),
  update: vi.fn(async (_id: string, _data: Record<string, unknown>) => undefined),
  findById: vi.fn(async (_id: string) => null as Record<string, unknown> | null),
  sendActivation: vi.fn(async (_email: string, _name: string, _url: string) => undefined),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/facades', () => ({
  userFacade: {
    getUsers: (filters: Record<string, unknown>, pagination: Record<string, unknown>) =>
      h.getUsers(filters, pagination),
    execute: (data: Record<string, unknown>) => h.execute(data),
  },
}));
vi.mock('@/repositories', () => ({
  getUserRepository: () => ({
    update: (id: string, data: Record<string, unknown>) => h.update(id, data),
    findById: (id: string) => h.findById(id),
  }),
}));
vi.mock('@/lib/email/resend', () => ({
  sendAccountActivationEmail: (email: string, name: string, url: string) =>
    h.sendActivation(email, name, url),
}));
vi.mock('@/lib/api/public-url', () => ({
  getPublicBaseUrl: (_request: Request) => 'https://app.test',
}));
vi.mock('@/lib/logger', () => ({
  logger: {
    warn: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    error: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    info: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    debug: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
  },
  childLogger: (_ctx?: unknown) => ({
    warn: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    error: (meta?: unknown) => {
      gate.errors.push(meta);
    },
    info: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
    debug: vi.fn((_meta?: unknown, _msg?: unknown) => undefined),
  }),
}));
vi.mock('@/lib/api/error-handler', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/error-handler')>();
  return {
    ...actual,
    validateBody: (body: unknown, schema: { parse: (data: unknown) => unknown }) => {
      if (gate.parsedBody) return gate.parsedBody;
      return actual.validateBody(body, schema);
    },
  };
});

import { GET, POST } from '@/app/api/users/route';

function get(withHeaders: boolean) {
  if (withHeaders) {
    return GET(
      new NextRequest('http://localhost/api/users', {
        headers: { 'x-request-id': 'req-users' },
      }),
    );
  }
  return GET(new NextRequest('http://localhost/api/users'));
}

function post(body: unknown, withHeaders: boolean) {
  const payload = JSON.stringify(body);
  if (withHeaders) {
    return POST(
      new NextRequest('http://localhost/api/users', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: payload,
      }),
    );
  }
  return POST(
    new NextRequest('http://localhost/api/users', {
      method: 'POST',
      body: payload,
    }),
  );
}

const address = { street: '1', city: 'Dakar', country: 'SN', postalCode: '10000' };

beforeEach(() => {
  vi.clearAllMocks();
  gate.parsedBody = null;
  gate.errors.length = 0;
  h.auth.mockResolvedValue({
    user: { id: 'admin-1', email: 'admin@example.com', roles: ['ADMIN'] },
  });
  h.getUsers.mockResolvedValue({
    success: true,
    data: [],
    pagination: { page: 1, limit: 20, total: 1 },
  });
  h.execute.mockResolvedValue({
    success: true,
    user: {
      id: '123',
      email: 'x@example.com',
      name: 'X',
      roles: ['CUSTOMER'],
      status: 'PENDING',
    },
    message: 'ok',
  });
  h.update.mockResolvedValue(undefined);
  h.findById.mockResolvedValue(null);
  h.sendActivation.mockResolvedValue(undefined);
});

describe('branches restantes /api/users', () => {
  it('utilise un total nul quand la pagination manque', async () => {
    h.getUsers.mockResolvedValueOnce({ success: true, data: [{ id: '1' }], total: 0 } as never);
    const response = await get(true);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.pagination.total).toBe(0);
  });

  it('refuse un nom vide et un compte sans nom', async () => {
    gate.parsedBody = { email: 'a@b.co', name: '   ' };
    const blank = await post({ email: 'a@b.co', name: '   ' }, false);
    expect(blank.status).toBe(500);

    gate.parsedBody = { email: 'a@b.co' };
    const missing = await post(
      { email: 'a@b.co', providerInfo: { type: 'INSTITUTION' } },
      true,
    );
    expect(missing.status).toBe(500);
    const messages = gate.errors.map((entry) =>
      entry && typeof entry === 'object' && 'error' in entry
        ? String((entry as { error: { message?: string } }).error.message)
        : '',
    );
    expect(messages).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/prénom et le nom/),
        expect.stringMatching(/nom est obligatoire/),
      ]),
    );
  });

  it('enregistre un individuel sans numéros et mappe un utilisateur incomplet', async () => {
    h.execute.mockResolvedValueOnce({
      success: true,
      user: {
        roles: 'CUSTOMER',
        name: '',
        firstName: '',
        lastName: '',
        updatedAt: new Date('2026-03-01T00:00:00.000Z'),
      },
      message: '',
    } as never);
    h.findById.mockResolvedValueOnce({ id: 'full' });

    const response = await post(
      {
        email: 'moussa@example.com',
        firstName: 'Moussa',
        lastName: 'Diallo',
        providerInfo: {
          type: 'INDIVIDUAL',
          category: 'BTP',
          individual: { firstName: 'Moussa', lastName: 'Diallo' },
          professionalAddress: address,
        },
      },
      true,
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(h.update).toHaveBeenCalledWith(
      '',
      expect.objectContaining({
        providerInfo: expect.objectContaining({
          individual: expect.objectContaining({ qualifications: [] }),
        }),
      }),
    );
    expect(h.findById).toHaveBeenCalledWith('');
    expect(h.sendActivation.mock.calls[0]?.[0]).toBeUndefined();
    expect(h.sendActivation.mock.calls[0]?.[1]).toBe('');
    expect(body.data.id).toBe('');
    expect(body.data.email).toBe('');
    expect(body.data.roles).toEqual([]);
    expect(body.data.status).toBe('PENDING');
    expect(body.data.updatedAt).toBe('2026-03-01T00:00:00.000Z');
  });

  it('complète le numéro d’enregistrement d’une institution', async () => {
    h.execute.mockResolvedValue({
      success: true,
      user: { id: 'inst', _id: 'inst', email: 'c@example.com', name: 'Clinique', roles: ['PROVIDER'] },
      message: 'ok',
    } as never);

    const cases = [{ siret: '8' }, { siren: '9' }, {}] as const;
    const expected = ['8', '9', ''];
    for (const [index, institution] of cases.entries()) {
      const response = await post(
        {
          email: 'clinique@example.com',
          providerInfo: {
            type: 'INSTITUTION',
            category: 'HEALTH',
            institution: { legalName: 'Clinique', ...institution },
            professionalAddress: address,
          },
        },
        index === 0,
      );
      expect(response.status).toBe(200);
      const payload = h.update.mock.calls[index]?.[1] as {
        providerInfo: { institution: { registrationNumber: string; certifications: string[] } };
      };
      expect(payload.providerInfo.institution.registrationNumber).toBe(expected[index]);
      expect(payload.providerInfo.institution.certifications).not.toEqual(
        expect.arrayContaining([expect.stringContaining('RCS:')]),
      );
    }
  });
});
