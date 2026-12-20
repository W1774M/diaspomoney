// @vitest-environment node
/**
 * Branches de repli du service support : noms, motifs, statuts, tickets.
 */
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ADMIN = '507f1f77bcf86cd799439011';
const TARGET = '507f1f77bcf86cd799439012';
const OTHER = '507f1f77bcf86cd799439013';

const {
  findById,
  update,
  createAuditLog,
  invalidateAppCache,
  issuePasswordReset,
  warn,
  counts,
  store,
} = vi.hoisted(() => ({
  findById: vi.fn(),
  update: vi.fn(),
  createAuditLog: vi.fn(),
  invalidateAppCache: vi.fn(),
  issuePasswordReset: vi.fn(),
  warn: vi.fn(),
  counts: { bookings: 2, transactions: 3, invoices: 4 },
  store: {
    history: [] as Array<Record<string, unknown>>,
    ticket: null as unknown,
    modifiedCount: 1,
    updateError: null as Error | null,
  },
}));

vi.mock('@/lib/mongodb', () => ({
  mongoClient: Promise.resolve({
    db: () => ({
      collection: (name: string) => ({
        countDocuments: async () =>
          name === 'transactions' ? counts.transactions : name === 'invoices' ? counts.invoices : counts.bookings,
        find: () => ({
          sort: () => ({ limit: () => ({ toArray: async () => store.history }) }),
        }),
        insertOne: async () => ({ insertedId: new ObjectId(OTHER) }),
        findOneAndUpdate: async () => store.ticket,
        updateOne: async () => {
          if (store.updateError) throw store.updateError;
          return { modifiedCount: store.modifiedCount };
        },
      }),
    }),
  }),
}));

vi.mock('@/repositories', () => ({
  getUserRepository: () => ({ findById, update }),
}));

vi.mock('@/lib/security/audit-logging', () => ({
  auditLogging: { createAuditLog },
}));

vi.mock('@/lib/cache/redis', () => ({ invalidateAppCache }));
vi.mock('@/lib/auth/password-reset', () => ({ issuePasswordReset }));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ warn, info: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));

import { ApiError } from '@/lib/api/error-handler';
import { USER_STATUSES } from '@/lib/constants';
import {
  applyImpersonationToToken,
  createImpersonationTicket,
  endImpersonation,
  getSupportSummary,
  redeemImpersonationTicket,
  requireSupportAgent,
  runSupportAction,
} from '@/lib/support/support.service';
import type { ImpersonationState } from '@/lib/support/impersonation-policy';

const agent = { id: ADMIN, name: 'Ada' };
const ctx = { baseUrl: 'https://diaspomoney.fr', ipAddress: '1.1.1.1', userAgent: 'vitest' };

function user(extra: Record<string, unknown> = {}) {
  return {
    id: TARGET,
    email: 'cible@test.fr',
    name: 'Cible',
    roles: ['CUSTOMER'],
    status: USER_STATUSES.ACTIVE,
    emailVerified: true,
    createdAt: new Date('2024-01-01T00:00:00.000Z'),
    ...extra,
  };
}

function ticket(extra: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(OTHER),
    targetId: TARGET,
    reason: 'ticket 123',
    expiresAt: new Date(Date.now() + 60_000),
    ...extra,
  };
}

function state(extra: Partial<ImpersonationState> = {}): ImpersonationState {
  return {
    ticketId: OTHER,
    adminId: ADMIN,
    adminName: 'Ada',
    targetId: TARGET,
    targetEmail: 'cible@test.fr',
    targetName: 'Cible',
    targetRoles: ['CUSTOMER'],
    reason: 'ticket 123',
    expiresAt: Date.now() + 60_000,
    ...extra,
  };
}

beforeEach(() => {
  findById.mockReset();
  update.mockReset();
  createAuditLog.mockReset();
  invalidateAppCache.mockReset();
  issuePasswordReset.mockReset();
  warn.mockReset();
  store.history = [];
  store.ticket = null;
  store.modifiedCount = 1;
  store.updateError = null;
  createAuditLog.mockResolvedValue(undefined);
  update.mockResolvedValue(undefined);
  invalidateAppCache.mockResolvedValue(undefined);
  issuePasswordReset.mockResolvedValue(true);
  findById.mockImplementation(async (id: string) => {
    if (id === ADMIN) return { id: ADMIN, name: 'Ada Admin', roles: ['ADMIN'], email: 'ada@test.fr' };
    if (id === TARGET) return user();
    return null;
  });
});

describe('support.service — branches', () => {
  it('reconnaît un agent et refuse les autres', async () => {
    await expect(requireSupportAgent(undefined)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    findById.mockResolvedValueOnce(null);
    await expect(requireSupportAgent(ADMIN)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    findById.mockResolvedValueOnce({ id: ADMIN, roles: ['CUSTOMER'], email: 'a@test.fr' });
    await expect(requireSupportAgent(ADMIN)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    findById.mockResolvedValueOnce({ _id: new ObjectId(ADMIN), roles: ['SUPERADMIN'], firstName: 'Ada', lastName: 'Lovelace' });
    await expect(requireSupportAgent(ADMIN)).resolves.toMatchObject({ name: 'Ada Lovelace' });

    findById.mockResolvedValueOnce({ id: ADMIN, roles: ['ADMIN'], email: 'ada@test.fr', name: '   ' });
    await expect(requireSupportAgent(ADMIN)).resolves.toMatchObject({ name: 'ada@test.fr' });

    findById.mockResolvedValueOnce({ roles: ['ADMIN'] });
    await expect(requireSupportAgent(ADMIN)).resolves.toMatchObject({ id: ADMIN, name: 'Utilisateur' });
  });

  it('résume un compte complet, un compte lacunaire, et l’historique partiel', async () => {
    store.history = [
      {
        id: 'log-1',
        action: 'SUPPORT_ACCOUNT_SUSPENDED',
        timestamp: new Date('2024-06-01T00:00:00.000Z'),
        details: { adminName: 'Ada', reason: 'ticket 123' },
      },
      { _id: new ObjectId(OTHER), action: 'SUPPORT_IMPERSONATION_STARTED', timestamp: 'hier' },
    ];
    const full = await getSupportSummary(TARGET);
    expect(full.user).toMatchObject({ email: 'cible@test.fr', status: 'ACTIVE', emailVerified: true });
    expect(full.counts).toEqual({ bookingsAsCustomer: 2, bookingsAsProvider: 2, transactions: 3, invoices: 4 });
    expect(full.canImpersonate).toBe(true);
    expect(full.history[0]).toMatchObject({ id: 'log-1', adminName: 'Ada', reason: 'ticket 123' });
    expect(full.history[1]?.adminName).toBe('');
    expect(full.history[1]?.at).toBe('hier');

    findById.mockResolvedValueOnce({ id: TARGET, roles: ['CUSTOMER'] });
    const bare = await getSupportSummary(TARGET);
    expect(bare.user.email).toBe('');
    expect(bare.user.status).toBe('PENDING');
    expect(bare.user.createdAt).toBeNull();
    expect(bare.user.emailVerified).toBe(false);
    expect(bare.canImpersonate).toBe(true);
    expect(bare.user.name).toBe('Utilisateur');

    findById.mockResolvedValueOnce({ id: TARGET, roles: ['ADMIN'], status: USER_STATUSES.SUSPENDED });
    const blocked = await getSupportSummary(TARGET);
    expect(blocked.canImpersonate).toBe(false);

    await expect(getSupportSummary('pas-un-id')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('refuse les actions invalides, soi-même, un admin, et un statut déjà atteint', async () => {
    await expect(runSupportAction(agent, TARGET, 1, 'ticket 123', ctx)).rejects.toMatchObject({ code: 'UNKNOWN_ACTION' });
    await expect(runSupportAction(agent, TARGET, 'nope', 'ticket 123', ctx)).rejects.toMatchObject({ code: 'UNKNOWN_ACTION' });
    await expect(runSupportAction(agent, TARGET, 'suspend', 'abc', ctx)).rejects.toBeInstanceOf(ApiError);
    await expect(runSupportAction(agent, TARGET, 'suspend', 12, ctx)).rejects.toMatchObject({ code: 'REASON_REQUIRED' });
    await expect(runSupportAction({ id: TARGET, name: 'Cible' }, TARGET, 'suspend', 'ticket 123', ctx)).rejects.toMatchObject({
      code: 'SELF_ACTION',
    });

    findById.mockResolvedValueOnce(user({ roles: ['ADMIN'] }));
    await expect(runSupportAction(agent, TARGET, 'suspend', 'ticket 123', ctx)).rejects.toMatchObject({ code: 'TARGET_PROTECTED' });

    findById.mockResolvedValueOnce(user({ status: USER_STATUSES.SUSPENDED }));
    await expect(runSupportAction(agent, TARGET, 'suspend', 'ticket 123', ctx)).rejects.toMatchObject({ code: 'NO_CHANGE' });

    findById.mockResolvedValueOnce(user({ status: USER_STATUSES.ACTIVE }));
    await expect(runSupportAction(agent, TARGET, 'reactivate', 'ticket 123', ctx)).rejects.toMatchObject({ code: 'NO_CHANGE' });

    findById.mockResolvedValueOnce(user({ status: USER_STATUSES.PENDING }));
    await expect(runSupportAction(agent, TARGET, 'reactivate', 'ticket 123', ctx)).rejects.toMatchObject({ code: 'PENDING_ACCOUNT' });
  });

  it('suspend, réactive et envoie un lien, y compris sans e-mail ni envoi', async () => {
    const longReason = `${'motif-'.repeat(120)}fin`;
    const suspended = await runSupportAction(agent, TARGET, 'suspend', longReason, ctx);
    expect(suspended).toEqual({ message: 'Compte suspendu.', status: 'SUSPENDED' });
    expect(createAuditLog).toHaveBeenCalledWith(
      'SUPPORT_ACCOUNT_SUSPENDED',
      'SUPPORT',
      expect.objectContaining({ reason: longReason.slice(0, 500) }),
      expect.objectContaining({ ipAddress: '1.1.1.1', userAgent: 'vitest', severity: 'HIGH', category: 'DATA_MODIFICATION' }),
    );

    findById.mockResolvedValueOnce(user({ status: USER_STATUSES.SUSPENDED, name: undefined, firstName: 'Léa', lastName: 'Martin' }));
    const reactivated = await runSupportAction(agent, TARGET, 'reactivate', 'ticket 123', { baseUrl: 'https://diaspomoney.fr' });
    expect(reactivated.status).toBe('ACTIVE');
    expect(createAuditLog).toHaveBeenCalledWith(
      'SUPPORT_ACCOUNT_REACTIVATED',
      'SUPPORT',
      expect.anything(),
      expect.not.objectContaining({ ipAddress: expect.anything() }),
    );

    findById.mockResolvedValueOnce(user({ email: '' }));
    await expect(runSupportAction(agent, TARGET, 'send-password-reset', 'ticket 123', ctx)).rejects.toMatchObject({ code: 'NO_EMAIL' });

    findById.mockResolvedValueOnce(user({ roles: ['SUPERADMIN'], email: 'admin@test.fr' }));
    issuePasswordReset.mockResolvedValueOnce(false);
    const failedSend = await runSupportAction(agent, TARGET, 'send-password-reset', 'ticket 123', ctx);
    expect(failedSend.message).toContain('n’a pas pu partir');

    issuePasswordReset.mockResolvedValueOnce(true);
    const sent = await runSupportAction(agent, TARGET, 'send-password-reset', 'ticket 123', ctx);
    expect(sent.message).toContain('envoyé');
    expect(createAuditLog).toHaveBeenCalledWith(
      'SUPPORT_PASSWORD_RESET_SENT',
      'SUPPORT',
      expect.objectContaining({ emailSent: true }),
      expect.anything(),
    );
  });

  it('ouvre un ticket ou le refuse selon la cible', async () => {
    await expect(createImpersonationTicket({ id: TARGET, name: 'Cible' }, TARGET, 'ticket 123', {})).rejects.toMatchObject({
      code: 'SELF_ACTION',
    });
    findById.mockResolvedValueOnce(user({ roles: ['ADMIN'] }));
    await expect(createImpersonationTicket(agent, TARGET, 'ticket 123', {})).rejects.toMatchObject({ code: 'TARGET_PROTECTED' });
    findById.mockResolvedValueOnce(user({ status: USER_STATUSES.SUSPENDED }));
    await expect(createImpersonationTicket(agent, TARGET, 'ticket 123', {})).rejects.toMatchObject({ code: 'TARGET_SUSPENDED' });

    const created = await createImpersonationTicket(agent, TARGET, 'ticket 123', { ipAddress: '10.0.0.1' });
    expect(created.ticketId).toBe(OTHER);
    expect(createAuditLog).toHaveBeenCalledWith(
      'SUPPORT_IMPERSONATION_REQUESTED',
      'SUPPORT',
      expect.anything(),
      expect.objectContaining({ category: 'DATA_ACCESS', ipAddress: '10.0.0.1' }),
    );
  });

  it('échange un ticket valide et rejette les autres', async () => {
    await expect(redeemImpersonationTicket(1, ADMIN)).resolves.toBeNull();
    await expect(redeemImpersonationTicket('pas-un-id', ADMIN)).resolves.toBeNull();
    await expect(redeemImpersonationTicket(OTHER, '')).resolves.toBeNull();

    store.ticket = { value: null, ok: 1, lastErrorObject: {} };
    await expect(redeemImpersonationTicket(OTHER, ADMIN)).resolves.toBeNull();
    expect(warn).toHaveBeenCalled();

    store.ticket = ticket();
    findById.mockResolvedValueOnce(null);
    await expect(redeemImpersonationTicket(OTHER, ADMIN)).resolves.toBeNull();

    store.ticket = ticket();
    findById.mockResolvedValueOnce({ id: ADMIN, roles: ['ADMIN'], name: 'Ada' });
    findById.mockResolvedValueOnce(null);
    await expect(redeemImpersonationTicket(OTHER, ADMIN)).resolves.toBeNull();

    store.ticket = ticket();
    findById.mockResolvedValueOnce({ id: ADMIN, roles: ['ADMIN'], email: 'ada@test.fr' });
    findById.mockResolvedValueOnce(user({ roles: ['ADMIN'] }));
    await expect(redeemImpersonationTicket(OTHER, ADMIN)).resolves.toBeNull();

    store.ticket = ticket();
    findById.mockResolvedValueOnce({ id: ADMIN, roles: ['ADMIN'], name: 'Ada' });
    findById.mockResolvedValueOnce(user({ status: USER_STATUSES.SUSPENDED }));
    await expect(redeemImpersonationTicket(OTHER, ADMIN)).resolves.toBeNull();

    store.ticket = ticket({ reason: undefined, targetId: TARGET });
    findById.mockResolvedValueOnce({ _id: new ObjectId(ADMIN), roles: ['ADMIN'], firstName: 'Ada' });
    findById.mockResolvedValueOnce({ id: TARGET, roles: ['CUSTOMER'], email: undefined, lastName: 'Martin' });
    const opened = await redeemImpersonationTicket(OTHER, ADMIN);
    expect(opened).toMatchObject({
      targetEmail: '',
      targetName: 'Martin',
      reason: '',
      adminName: 'Ada',
    });
  });

  it('clôt une consultation une seule fois, et ignore un ticket illisible', async () => {
    await endImpersonation(state({ ticketId: 'non' }), 'manual');
    expect(createAuditLog).not.toHaveBeenCalled();

    store.modifiedCount = 0;
    await endImpersonation(state(), 'expired');
    expect(createAuditLog).not.toHaveBeenCalled();

    store.modifiedCount = 1;
    await endImpersonation(state(), 'manual');
    expect(createAuditLog).toHaveBeenCalledWith(
      'SUPPORT_IMPERSONATION_ENDED',
      'SUPPORT',
      expect.objectContaining({ cause: 'manual' }),
      expect.objectContaining({ severity: 'LOW' }),
    );
  });

  it('pose, retire ou laisse expirer la consultation sur le jeton', async () => {
    store.updateError = new Error('journal');
    const expired = await applyImpersonationToToken(
      { impersonation: state({ expiresAt: Date.now() - 1000 }) },
      undefined,
      null,
    );
    expect(expired['impersonation']).toBeUndefined();
    expect(warn).toHaveBeenCalled();

    const untouched = await applyImpersonationToToken({ userId: ADMIN }, 'signIn', { impersonationTicket: OTHER });
    expect((untouched as Record<string, unknown>)['impersonation']).toBeUndefined();

    store.updateError = new Error('fin');
    const ended = await applyImpersonationToToken(
      { impersonation: state() },
      'update',
      { endImpersonation: true },
    );
    expect(ended['impersonation']).toBeUndefined();

    store.updateError = null;
    store.ticket = null;
    const missed = await applyImpersonationToToken({ userId: ADMIN }, 'update', { impersonationTicket: OTHER });
    expect((missed as Record<string, unknown>)['impersonation']).toBeUndefined();

    store.ticket = ticket();
    const started = await applyImpersonationToToken({ userId: ADMIN }, 'update', { impersonationTicket: OTHER });
    expect((started as Record<string, unknown>)['impersonation']).toMatchObject({ targetId: TARGET });

    const busy = await applyImpersonationToToken(
      { userId: ADMIN, impersonation: state() },
      'update',
      { impersonationTicket: OTHER },
    );
    expect(busy['impersonation']).toMatchObject({ targetId: TARGET });

    const noUser = await applyImpersonationToToken({}, 'update', 'pas-un-objet');
    expect((noUser as Record<string, unknown>)['impersonation']).toBeUndefined();

    const empty = await applyImpersonationToToken({}, 'update', null);
    expect((empty as Record<string, unknown>)['impersonation']).toBeUndefined();

    const anonymous = await applyImpersonationToToken({}, 'update', { impersonationTicket: OTHER });
    expect((anonymous as Record<string, unknown>)['impersonation']).toBeUndefined();
  });
});
