/**
 * Branches encore ouvertes de GET/POST/DELETE /api/csm/portfolio/providers.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import { NextRequest } from 'next/server';

const CSM_ID = '64d2f9c3e6a1b2c3d4e5f678';
const PROVIDER_ID = '650000000000000000000001';
const URL = 'http://localhost:3000/api/csm/portfolio/providers';

const h = vi.hoisted(() => ({
  auth: vi.fn(async (): Promise<unknown> => ({
    user: { id: CSM_ID, name: 'Camille', roles: ['CSM'] },
  })),
  findOne: vi.fn(
    async (
      _filter: Record<string, unknown>,
      _options?: Record<string, unknown>,
    ): Promise<Record<string, unknown> | null> => ({ csmPortfolioProviderIds: [PROVIDER_ID] }),
  ),
  updateOne: vi.fn(async (_filter: Record<string, unknown>, _update: Record<string, unknown>) => ({
    modifiedCount: 1,
  })),
  propose: vi.fn(
    async (
      _provider: Record<string, unknown>,
      _ctx: Record<string, unknown>,
    ): Promise<{ status: string; providerId?: string; message?: string }> => ({
      status: 'created',
      providerId: 'new-1',
    }),
  ),
  invalidate: vi.fn(async (_scope: string) => undefined),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/lib/database/mongodb', () => ({
  getMongoClient: async () => ({
    db: () => ({
      collection: () => ({
        findOne: (filter: Record<string, unknown>, options?: Record<string, unknown>) =>
          h.findOne(filter, options),
        updateOne: (filter: Record<string, unknown>, update: Record<string, unknown>) =>
          h.updateOne(filter, update),
      }),
    }),
  }),
}));
vi.mock('@/lib/cache/redis', () => ({
  invalidateAppCache: (scope: string) => h.invalidate(scope),
}));
vi.mock('@/services/csm/propose-provider.use-case', () => ({
  proposeProviderForCsm: (provider: Record<string, unknown>, ctx: Record<string, unknown>) =>
    h.propose(provider, ctx),
}));

import { DELETE, GET, POST } from '@/app/api/csm/portfolio/providers/route';

const methods = ['GET', 'POST', 'DELETE'] as const;
type Method = (typeof methods)[number];

function invoke(method: Method, raw?: unknown) {
  if (method === 'GET') return GET(new NextRequest(URL));
  const request = new NextRequest(URL, {
    method,
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });
  const payload = raw === undefined ? { providerId: PROVIDER_ID } : raw;
  vi.spyOn(request, 'json').mockResolvedValue(payload as never);
  return method === 'POST' ? POST(request) : DELETE(request);
}

function proposalContext(): Record<string, unknown> {
  const ctx = h.propose.mock.calls.at(-1)?.[1];
  if (!ctx) throw new Error('proposition non appelée');
  return ctx;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { id: CSM_ID, name: 'Camille', roles: ['CSM'] } });
  h.findOne.mockResolvedValue({ csmPortfolioProviderIds: [PROVIDER_ID] });
  h.updateOne.mockResolvedValue({ modifiedCount: 1 });
  h.propose.mockResolvedValue({ status: 'created', providerId: 'new-1' } as never);
});

describe('session du portefeuille CSM', () => {
  it.each(
    methods.flatMap((method) =>
      (
        [
          ['session absente', null],
          ['sans utilisateur', {}],
          ['sans identifiant', { user: { roles: ['CSM'] } }],
          ['identifiant vide', { user: { id: '', roles: ['CSM'] } }],
        ] as const
      ).map(([label, session]) => [method, label, session] as const),
    ),
  )('%s répond 401 si %s', async (method, _label, session) => {
    h.auth.mockResolvedValue(session);
    const res = await invoke(method);
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('Non autorisé');
    expect(h.findOne).not.toHaveBeenCalled();
    expect(h.updateOne).not.toHaveBeenCalled();
    expect(h.propose).not.toHaveBeenCalled();
  });

  it.each(
    methods.flatMap((method) =>
      (
        [
          ['rôles absents', { id: CSM_ID }],
          ['rôles vides', { id: CSM_ID, roles: [] as string[] }],
          ['un client', { id: CSM_ID, roles: ['CUSTOMER'] }],
        ] as const
      ).map(([label, user]) => [method, label, user] as const),
    ),
  )('%s répond 403 si %s', async (method, _label, user) => {
    h.auth.mockResolvedValue({ user });
    const res = await invoke(method);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('Accès non autorisé');
  });
});

describe('GET /api/csm/portfolio/providers', () => {
  it.each([
    ['document absent', null, []],
    ['champ absent', {}, []],
    ['champ nul', { csmPortfolioProviderIds: null }, []],
    ['portefeuille vide', { csmPortfolioProviderIds: [] as string[] }, []],
    ['portefeuille rempli', { csmPortfolioProviderIds: [PROVIDER_ID, 'autre'] }, [PROVIDER_ID, 'autre']],
  ])('retourne les identifiants quand le compte est %s', async (_label, doc, expected) => {
    h.findOne.mockResolvedValue(doc);
    const res = await GET(new NextRequest(URL));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, providerIds: expected });
    expect(h.invalidate).not.toHaveBeenCalled();
  });
});

describe('POST /api/csm/portfolio/providers', () => {
  it('refuse un corps nul avant le schéma', async () => {
    const res = await invoke('POST', null);
    expect(res.status).toBe(400);
    expect(h.propose).not.toHaveBeenCalled();
    expect(h.updateOne).not.toHaveBeenCalled();
  });

  it('refuse un corps qui n’est pas un objet', async () => {
    const res = await invoke('POST', 'texte');
    expect(res.status).toBe(400);
    expect(h.propose).not.toHaveBeenCalled();
  });

  it('propose un prestataire sans nom de CSM', async () => {
    h.auth.mockResolvedValue({ user: { id: CSM_ID, roles: ['CSM'] } });
    const res = await invoke('POST', { provider: { lastName: 'Sow', phone: '0601020304' } });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, status: 'created', providerId: 'new-1' });
    const ctx = proposalContext();
    expect(ctx['csmId']).toBe(CSM_ID);
    expect(ctx['csmName']).toBeUndefined();
    expect(ctx['baseUrl']).toEqual(expect.any(String));
    expect(h.updateOne).not.toHaveBeenCalled();
  });

  it('transmet le nom du CSM quand il est renseigné', async () => {
    const res = await invoke('POST', { provider: { lastName: 'Sow', email: 'sow@exemple.fr' } });
    expect(res.status).toBe(200);
    expect(proposalContext()['csmName']).toBe('Camille');
  });

  it('renvoie 409 quand la proposition est en conflit', async () => {
    h.propose.mockResolvedValueOnce({ status: 'conflict', message: 'Conflit e-mail' } as never);
    const res = await invoke('POST', { provider: { lastName: 'Sow', email: 'awa@exemple.fr' } });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('Conflit e-mail');
  });
});

describe('DELETE /api/csm/portfolio/providers', () => {
  it('retire le prestataire et invalide le cache', async () => {
    const res = await invoke('DELETE');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });

    const filter = h.updateOne.mock.calls.at(-1)?.[0] as { _id: { toString(): string } } | undefined;
    if (!filter) throw new Error('updateOne non appelé');
    expect(filter._id).toBeInstanceOf(ObjectId);
    expect(filter._id.toString()).toBe(CSM_ID);
    expect(h.updateOne.mock.calls.at(-1)?.[1]).toEqual({
      $pull: { csmPortfolioProviderIds: PROVIDER_ID },
    });
    expect(h.invalidate).toHaveBeenCalledWith('UserRepository');
  });

  it('refuse un identifiant de prestataire invalide', async () => {
    const res = await invoke('DELETE', { providerId: 'court' });
    expect(res.status).toBe(400);
    expect(h.updateOne).not.toHaveBeenCalled();
    expect(h.invalidate).not.toHaveBeenCalled();
  });
});
