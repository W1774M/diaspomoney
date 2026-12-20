// @vitest-environment node
/**
 * Branches de MongoUserRepository avec une collection mockée.
 * Le constructeur n'accepte pas de client : on remplace mongoClient.
 */
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  findOne,
  find,
  insertOne,
  findOneAndUpdate,
  deleteOne,
  countDocuments,
  toArray,
  captureException,
  userFindOne,
  save,
  UserCtor,
} = vi.hoisted(() => {
  const toArray = vi.fn();
  const save = vi.fn();
  const userFindOne = vi.fn();
  const UserCtor = vi.fn(function UserCtor(this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data);
    this['save'] = save;
    this['toObject'] = () => ({ ...data, _id: data['_id'] ?? 'generated-id' });
  });
  return {
    findOne: vi.fn(),
    find: vi.fn(),
    insertOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
    deleteOne: vi.fn(),
    countDocuments: vi.fn(),
    toArray,
    captureException: vi.fn(),
    userFindOne,
    save,
    UserCtor,
  };
});

vi.mock('@/lib/mongodb', () => ({
  mongoClient: Promise.resolve({
    db: () => ({
      collection: () => ({
        findOne,
        find,
        insertOne,
        findOneAndUpdate,
        deleteOne,
        countDocuments,
      }),
    }),
  }),
  default: vi.fn(),
}));
vi.mock('@sentry/nextjs', () => ({ captureException }));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/decorators/log.decorator', () => ({
  Log: () => (_target: unknown, _key: string, descriptor: PropertyDescriptor) => descriptor,
}));
vi.mock('@/lib/decorators/cache.decorator', () => ({
  Cacheable: () => (_target: unknown, _key: string, descriptor: PropertyDescriptor) => descriptor,
  InvalidateCache: () => (_target: unknown, _key: string, descriptor: PropertyDescriptor) => descriptor,
}));
vi.mock('@/models/User', () => ({ default: Object.assign(UserCtor, { findOne: userFindOne }) }));

import { MongoUserRepository } from '@/repositories/implementations/MongoUserRepository';

const OID = '507f1f77bcf86cd799439011';
const dbError = new Error('base indisponible');

let emailHit: Record<string, unknown> | null = null;
let readHit: Record<string, unknown> | null = null;
let mongooseHit: unknown = null;

function userDoc(extra: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(OID),
    email: 'ada@test.fr',
    firstName: 'Ada',
    lastName: 'Lovelace',
    status: 'ACTIVE',
    roles: ['CUSTOMER'],
    emailVerified: true,
    kycStatus: 'APPROVED',
    countryOfResidence: 'FR',
    phone: '0600000000',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-02T00:00:00Z'),
    ...extra,
  };
}

function chain() {
  const query: {
    sort: (value: unknown) => typeof query;
    skip: (value: unknown) => typeof query;
    limit: (value: unknown) => typeof query;
    toArray: typeof toArray;
  } = {
    sort: () => query,
    skip: () => query,
    limit: () => query,
    toArray,
  };
  return query;
}

function mongooseQuery() {
  const query: {
    select: () => typeof query;
    lean: () => typeof query;
    exec: () => Promise<unknown>;
  } = {
    select: () => query,
    lean: () => query,
    exec: async () => mongooseHit,
  };
  return query;
}

describe('MongoUserRepository — branches', () => {
  const repo = new MongoUserRepository();

  beforeEach(() => {
    vi.clearAllMocks();
    emailHit = null;
    readHit = null;
    mongooseHit = null;
    findOne.mockImplementation(async (filter?: Record<string, unknown>) => {
      if (filter && Object.prototype.hasOwnProperty.call(filter, 'email')) return emailHit;
      return readHit;
    });
    find.mockImplementation(() => chain());
    toArray.mockResolvedValue([]);
    countDocuments.mockResolvedValue(0);
    insertOne.mockResolvedValue({ insertedId: new ObjectId(OID) });
    findOneAndUpdate.mockResolvedValue(null);
    deleteOne.mockResolvedValue({ deletedCount: 0 });
    save.mockResolvedValue(undefined);
    userFindOne.mockImplementation(() => mongooseQuery());
  });

  it('lit, liste et compte, y compris les documents absents', async () => {
    expect(await repo.findById('pas-un-id')).toBeNull();
    expect(await repo.findById(OID)).toBeNull();
    expect(await repo.findOne({ email: 'a@b.c' })).toBeNull();
    expect(await repo.findAll()).toEqual([]);
    expect(await repo.count()).toBe(0);
    expect(await repo.exists('pas-un-id')).toBe(false);
    expect(await repo.exists(OID)).toBe(false);
    expect(await repo.findByEmail('')).toBeNull();
    expect(await repo.findByEmail('ADA@TEST.FR')).toBeNull();

    readHit = userDoc();
    emailHit = userDoc();
    toArray.mockResolvedValue([userDoc(), userDoc({ roles: 'ADMIN', name: 'Nom', emailVerified: undefined, isEmailVerified: true })]);
    countDocuments.mockResolvedValue(2);
    const found = await repo.findById(OID);
    expect(found?.id).toBe(OID);
    expect(found?.['isActive']).toBe(true);
    expect((await repo.findAll({ role: 'CUSTOMER' })).length).toBe(2);
    expect(await repo.findOne({ email: 'ada@test.fr' })).toMatchObject({ email: 'ada@test.fr' });
    expect(await repo.count({ status: 'ACTIVE' })).toBe(2);
    expect(await repo.exists(OID)).toBe(true);
    expect((await repo.findByEmail('Ada@Test.FR'))?.id).toBe(OID);
    expect((await repo.findByRole('CUSTOMER')).length).toBe(2);
    expect((await repo.findByStatus('ACTIVE')).length).toBe(2);
  });

  it('mappe les variantes de document', async () => {
    readHit = userDoc({
      name: 'Ada L',
      roles: 'CUSTOMER',
      countryOfResidence: undefined,
      country: 'SN',
      emailVerified: undefined,
      isEmailVerified: false,
      kycStatus: undefined,
    });
    const mapped = await repo.findById(OID);
    expect(mapped).toMatchObject({ name: 'Ada L', country: 'SN', isEmailVerified: false });
    readHit = userDoc({ roles: ['ADMIN'] });
    expect((await repo.findById(OID))?.email).toBe('ada@test.fr');
    readHit = userDoc();
    delete (readHit as { roles?: unknown }).roles;
    expect(await repo.findById(OID)).toBeTruthy();

    readHit = { email: 'x@y.z' };
    await expect(repo.findById(OID)).rejects.toThrow('Unable to extract _id');
    expect(captureException).toHaveBeenCalled();
  });

  it('pagine avec page, offset, tri et limites défensives', async () => {
    readHit = userDoc();
    toArray.mockResolvedValue([userDoc()]);
    countDocuments.mockResolvedValue(5);
    const paged = await repo.findWithPagination({ status: 'ACTIVE' }, { limit: 2, page: 2, offset: 2, sort: { createdAt: 1 } });
    expect(paged.pagination).toMatchObject({ page: 2, limit: 2, hasNext: true, hasPrev: true, total: 5 });

    const fromOffset = await repo.findWithPagination(undefined, { limit: 10, page: 0, offset: 25 });
    expect(fromOffset.pagination.page).toBe(3);

    const clamped = await repo.findWithPagination({}, { limit: 0, page: 1, offset: -4 });
    expect(clamped.pagination.limit).toBe(1);
    expect(clamped.pagination.offset).toBe(0);

    const defaults = await repo.findWithPagination();
    expect(defaults.pagination).toMatchObject({ page: 1, limit: 50, offset: 0 });
  });

  it('crée un utilisateur, refuse les doublons et ignore un _id inutilisable', async () => {
    readHit = userDoc({ email: 'ada@test.fr' });
    const created = await repo.create({ email: '  Ada@test.fr ', firstName: 'Ada', lastName: 'Lovelace' });
    expect(created.email).toBe('ada@test.fr');
    expect(insertOne).toHaveBeenCalledWith(expect.objectContaining({ email: 'ada@test.fr', status: 'PENDING' }));

    const oid = new ObjectId();
    await repo.create({ email: 'b@test.fr', _id: oid, status: 'ACTIVE' } as never);
    await repo.create({ email: 'c@test.fr', _id: OID });
    await repo.create({ email: 'd@test.fr', _id: { nope: true } as never });
    const throwing: Record<string, unknown> = {};
    Object.defineProperty(throwing, 'constructor', { get() { throw new Error('ctor'); } });
    await repo.create({ firstName: 'Sans email', _id: throwing as never });

    emailHit = { _id: new ObjectId(), id: 'legacy' };
    await expect(repo.create({ email: 'ada@test.fr' })).rejects.toThrow('existe déjà');

    emailHit = null;
    readHit = null;
    await expect(repo.create({ email: 'vide@test.fr' })).rejects.toThrow('Failed to create user');

    insertOne.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 11000, keyPattern: { email: 1 } }));
    await expect(repo.create({ email: 'a@test.fr' })).rejects.toThrow('cet email existe déjà');
    insertOne.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 11001, keyPattern: { phone: 1 } }));
    await expect(repo.create({ email: 'a@test.fr' })).rejects.toThrow('ce phone existe déjà');
    insertOne.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 11000 }));
    await expect(repo.create({ email: 'a@test.fr' })).rejects.toThrow('cet email existe déjà');
    insertOne.mockRejectedValueOnce(dbError);
    await expect(repo.create({ email: 'a@test.fr' })).rejects.toBe(dbError);
    expect(captureException).toHaveBeenCalled();
  });

  it('crée avec mot de passe : doublons, défauts et erreurs de sauvegarde', async () => {
    readHit = userDoc();
    emailHit = { id: 'sans-object-id' };
    await expect(repo.createWithPassword({ email: ' Ada@test.fr ', password: 'Secret-1' })).rejects.toThrow('existe déjà');

    emailHit = null;
    mongooseHit = { _id: { toString: () => 'mongoose-id' } };
    await expect(repo.createWithPassword({ email: 'ada@test.fr', password: 'Secret-1' })).rejects.toThrow('existe déjà');

    mongooseHit = null;
    const oid = new ObjectId();
    const rich = await repo.createWithPassword({
      email: 'ada@test.fr',
      password: 'Secret-1',
      name: 'Ada Lovelace',
      firstName: 'Ada',
      lastName: 'Lovelace',
      phone: ' 06 ',
      country: 'SN',
      roles: ['ADMIN'],
      status: 'ACTIVE',
      isEmailVerified: true,
      marketingConsent: true,
      kycStatus: 'APPROVED',
      _id: oid,
    } as never);
    expect(rich.id).toBeDefined();
    expect(UserCtor).toHaveBeenCalledWith(expect.objectContaining({
      email: 'ada@test.fr',
      countryOfResidence: 'SN',
      roles: ['ADMIN'],
      status: 'ACTIVE',
      emailVerified: true,
      marketingConsent: true,
      _id: oid,
    }));

    await repo.createWithPassword({
      email: 'b@test.fr',
      firstName: 'Bea',
      lastName: 'Curie',
      countryOfResidence: 'FR',
      emailVerified: true,
      _id: OID,
    });
    expect(UserCtor).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Bea Curie',
      roles: ['CUSTOMER'],
      status: 'PENDING',
      emailVerified: true,
      marketingConsent: false,
      kycStatus: 'PENDING',
      _id: OID,
    }));

    await repo.createWithPassword({ firstName: 'No', lastName: 'Mail', phone: '', _id: { nope: true } as never });
    const throwing: Record<string, unknown> = {};
    Object.defineProperty(throwing, 'constructor', { get() { throw new Error('ctor'); } });
    await repo.createWithPassword({ email: 'c@test.fr', _id: throwing as never });

    save.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 11000, keyPattern: { email: 1 } }));
    await expect(repo.createWithPassword({ email: 'd@test.fr', password: 'x' })).rejects.toThrow('cet email existe déjà');
    save.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 11001, keyPattern: { phone: 1 } }));
    await expect(repo.createWithPassword({ email: 'd@test.fr' })).rejects.toThrow('ce phone existe déjà');
    save.mockRejectedValueOnce(new Error('Un compte existe déjà'));
    await expect(repo.createWithPassword({ email: 'd@test.fr' })).rejects.toThrow('existe déjà');
    expect(captureException).not.toHaveBeenCalled();

    findOne.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 11000, keyPattern: { city: 1 } }));
    await expect(repo.createWithPassword({ email: 'e@test.fr' })).rejects.toThrow('ce city existe déjà');
    findOne.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 11001 }));
    await expect(repo.createWithPassword({ email: 'e@test.fr' })).rejects.toThrow('cet email existe déjà');
    findOne.mockRejectedValueOnce(dbError);
    await expect(repo.createWithPassword({ email: 'e@test.fr' })).rejects.toBe(dbError);
    expect(captureException).toHaveBeenCalled();
  });

  it('met à jour, supprime et change le mot de passe', async () => {
    expect(await repo.update('pas-un-id', { firstName: 'X' })).toBeNull();
    expect(await repo.delete('pas-un-id')).toBe(false);
    expect(await repo.update(OID, { firstName: 'X' })).toBeNull();
    expect(await repo.delete(OID)).toBe(false);

    const doc = userDoc();
    findOneAndUpdate.mockResolvedValue(doc);
    expect((await repo.update(OID, { firstName: 'Zoe' }))?.id).toBe(OID);
    findOneAndUpdate.mockResolvedValueOnce({ value: doc, ok: 1, lastErrorObject: { n: 1 } });
    expect((await repo.update(OID, { firstName: 'Zoe' }))?.email).toBe('ada@test.fr');

    deleteOne.mockResolvedValue({ deletedCount: 1 });
    expect(await repo.delete(OID)).toBe(true);

    expect(await repo.updatePassword('', 'hash')).toBe(false);
    expect(await repo.updatePassword(null as unknown as string, 'hash')).toBe(false);
    findOneAndUpdate.mockResolvedValue(null);
    expect(await repo.updatePassword(OID, 'hash', false)).toBe(false);
    findOneAndUpdate.mockResolvedValue(doc);
    expect(await repo.updatePassword(OID, 'hash')).toBe(true);
    const withDate = findOneAndUpdate.mock.calls.at(-1)?.[1] as { $set: Record<string, unknown> };
    expect(withDate.$set['passwordChangedAt']).toBeInstanceOf(Date);

    findOneAndUpdate.mockClear();
    await repo.updatePassword(OID, 'hash', false);
    const withoutDate = findOneAndUpdate.mock.calls.at(-1)?.[1] as { $set: Record<string, unknown> };
    expect(withoutDate.$set['passwordChangedAt']).toBeUndefined();
  });

  it('vérifie le mot de passe, l’e-mail, le KYC et la 2FA', async () => {
    expect(await repo.verifyPassword('pas-un-id', 'x')).toBe(false);
    expect(await repo.verifyPassword(OID, 'x')).toBe(false);
    mongooseHit = { comparePassword: vi.fn(async () => true) };
    expect(await repo.verifyPassword(OID, 'x')).toBe(false);
    const compare = vi.fn(async (password: string) => password === 'ok');
    mongooseHit = { password: 'hash', comparePassword: compare };
    expect(await repo.verifyPassword(OID, 'ok')).toBe(true);
    expect(await repo.verifyPassword(OID, 'ko')).toBe(false);
    userFindOne.mockImplementationOnce(() => ({ exec: async () => { throw dbError; } }));
    expect(await repo.verifyPassword(OID, 'ok')).toBe(false);
    expect(captureException).toHaveBeenCalled();

    findOneAndUpdate.mockResolvedValue(userDoc());
    expect(await repo.verifyEmail(OID)).toBe(true);
    expect(await repo.updateKYCStatus(OID, 'APPROVED')).toBe(true);
    expect(await repo.setup2FA(OID, 'SEC', ['A'])).toBe(true);
    expect(await repo.enable2FA(OID)).toBe(true);
    expect(await repo.disable2FA(OID)).toBe(true);
    expect(await repo.update2FABackupCodes(OID, ['B'])).toBe(true);
    findOneAndUpdate.mockResolvedValue(null);
    expect(await repo.verifyEmail(OID)).toBe(false);

    readHit = userDoc({ twoFactorSecret: 'SEC', twoFactorBackupCodes: ['A'], twoFactorEnabled: false });
    expect(await repo.get2FAInfo(OID)).toEqual({ twoFactorSecret: 'SEC', twoFactorBackupCodes: ['A'], twoFactorEnabled: false });
    readHit = userDoc({ twoFactorSecret: 'SEC' });
    expect(await repo.get2FAInfo(OID)).toEqual({ twoFactorSecret: 'SEC' });
    readHit = userDoc({ twoFactorBackupCodes: [] });
    expect(await repo.get2FAInfo(OID)).toEqual({ twoFactorBackupCodes: [] });
    readHit = userDoc({ twoFactorEnabled: true });
    expect(await repo.get2FAInfo(OID)).toEqual({ twoFactorEnabled: true });
    readHit = userDoc();
    const bare = await repo.get2FAInfo(OID);
    expect(bare?.twoFactorSecret).toBeUndefined();
    readHit = null;
    expect(await repo.get2FAInfo(OID)).toBeNull();
  });

  it('applique chaque filtre de recherche', async () => {
    toArray.mockResolvedValue([userDoc()]);
    countDocuments.mockResolvedValue(1);
    await repo.findUsersWithFilters({});
    await repo.findUsersWithFilters(
      {
        role: 'CUSTOMER',
        roles: ['ADMIN'],
        status: 'ACTIVE',
        email: 'ada@test.fr',
        phone: '+336',
        country: 'FR',
        isActive: true,
        isEmailVerified: true,
        kycStatus: 'APPROVED',
        specialty: 'cardio',
        city: 'Dakar',
      },
      { limit: 10, page: 2, sort: { createdAt: 1, email: -1 } },
    );
    await repo.findUsersWithFilters(
      { status: ['ACTIVE', 'PENDING'], isActive: false, isEmailVerified: false } as never,
      { limit: 5, page: 1, offset: 5, sort: { lastName: -1 } },
    );
    const page = await repo.findUsersWithFilters({ role: 'CSM' }, { limit: 10, page: 0 });
    expect(page.total).toBe(1);
  });

  it('relaye les pannes de la collection vers Sentry', async () => {
    findOne.mockRejectedValue(dbError);
    toArray.mockRejectedValue(dbError);
    countDocuments.mockRejectedValue(dbError);
    findOneAndUpdate.mockRejectedValue(dbError);
    deleteOne.mockRejectedValue(dbError);
    find.mockImplementation(() => {
      throw dbError;
    });

    await expect(repo.findById(OID)).rejects.toBe(dbError);
    await expect(repo.findAll()).rejects.toBe(dbError);
    await expect(repo.findOne({})).rejects.toBe(dbError);
    await expect(repo.count()).rejects.toBe(dbError);
    await expect(repo.exists(OID)).rejects.toBe(dbError);
    await expect(repo.findWithPagination()).rejects.toBe(dbError);
    await expect(repo.update(OID, {})).rejects.toBe(dbError);
    await expect(repo.delete(OID)).rejects.toBe(dbError);
    await expect(repo.updatePassword(OID, 'h')).rejects.toBe(dbError);
    await expect(repo.verifyEmail(OID)).rejects.toBe(dbError);
    await expect(repo.updateKYCStatus(OID, 'APPROVED')).rejects.toBe(dbError);
    await expect(repo.setup2FA(OID, 's', [])).rejects.toBe(dbError);
    await expect(repo.enable2FA(OID)).rejects.toBe(dbError);
    await expect(repo.disable2FA(OID)).rejects.toBe(dbError);
    await expect(repo.update2FABackupCodes(OID, [])).rejects.toBe(dbError);
    await expect(repo.get2FAInfo(OID)).rejects.toBe(dbError);
    await expect(repo.findUsersWithFilters({})).rejects.toBe(dbError);
    await expect(repo.findByRole('CUSTOMER')).rejects.toBe(dbError);
    await expect(repo.findByStatus('ACTIVE')).rejects.toBe(dbError);
    expect(captureException).toHaveBeenCalled();
  });
});
