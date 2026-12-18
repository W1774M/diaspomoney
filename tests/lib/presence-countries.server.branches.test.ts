// @vitest-environment node
/**
 * Branches de presence-countries.server : mapping, seed, listage.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  dbConnect: vi.fn(async () => undefined),
  updateOne: vi.fn(),
  getCollection: vi.fn(),
  estimatedDocumentCount: vi.fn(),
  insertMany: vi.fn(),
  findSortLean: vi.fn(),
  find: vi.fn(),
  sort: vi.fn(),
  lean: vi.fn(),
}));

vi.mock('@/lib/mongodb', () => ({
  default: h.dbConnect,
  getCollection: h.getCollection,
}));

vi.mock('@/models/PresenceCountry', () => ({
  default: {
    estimatedDocumentCount: (...args: unknown[]) => h.estimatedDocumentCount(...args),
    insertMany: (...args: unknown[]) => h.insertMany(...args),
    find: (...args: unknown[]) => h.find(...args),
  },
}));

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
}));

vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  listPresenceCountries,
  toPresenceCountry,
} from '@/lib/presence-countries.server';
import { DEFAULT_PRESENCE_COUNTRIES } from '@/lib/presence-countries';

beforeEach(() => {
  vi.clearAllMocks();
  h.getCollection.mockResolvedValue({ updateOne: h.updateOne });
  h.find.mockReturnValue({ sort: h.sort });
  h.sort.mockReturnValue({ lean: h.lean });
  h.lean.mockResolvedValue([]);
  h.updateOne.mockResolvedValue({ upsertedCount: 0 });
  h.estimatedDocumentCount.mockResolvedValue(0);
  h.insertMany.mockResolvedValue([]);
});

describe('presence-countries.server — branches', () => {
  it('mappe un document lean avec order par défaut à 0', () => {
    expect(
      toPresenceCountry({
        _id: { toString: () => 'id-1' },
        iso: 'CM',
        name: 'Cameroun',
        preposition: 'au',
        status: 'present',
      }),
    ).toEqual({
      id: 'id-1',
      iso: 'CM',
      name: 'Cameroun',
      preposition: 'au',
      status: 'present',
      order: 0,
    });

    expect(
      toPresenceCountry({
        _id: 'raw',
        iso: 'SN',
        name: 'Sénégal',
        preposition: 'au',
        status: 'coming_soon',
        order: 3,
      }),
    ).toMatchObject({ id: 'raw', order: 3 });
  });

  it('ne reseede pas si le marqueur existe déjà', async () => {
    h.updateOne.mockResolvedValueOnce({ upsertedCount: 0 });
    h.lean.mockResolvedValueOnce([
      { _id: 'a', iso: 'CM', name: 'Cameroun', preposition: 'au', status: 'present', order: 1 },
    ]);
    const list = await listPresenceCountries();
    expect(h.dbConnect).toHaveBeenCalled();
    expect(h.estimatedDocumentCount).not.toHaveBeenCalled();
    expect(h.insertMany).not.toHaveBeenCalled();
    expect(list).toHaveLength(1);
    expect(list[0]?.iso).toBe('CM');
  });

  it('seede la liste par défaut seulement si la collection est vide', async () => {
    h.updateOne.mockResolvedValueOnce({ upsertedCount: 1 });
    h.estimatedDocumentCount.mockResolvedValueOnce(0);
    await listPresenceCountries();
    expect(h.insertMany).toHaveBeenCalledWith(DEFAULT_PRESENCE_COUNTRIES, { ordered: false });

    h.updateOne.mockResolvedValueOnce({ upsertedCount: 1 });
    h.estimatedDocumentCount.mockResolvedValueOnce(4);
    await listPresenceCountries();
    expect(h.insertMany).toHaveBeenCalledTimes(1);
  });
});
