import * as Sentry from '@sentry/nextjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { auth } from '@/auth';
import { Audit } from '@/lib/decorators/audit.decorator';
import { Authorize } from '@/lib/decorators/authorize.decorator';
import { Deprecated } from '@/lib/decorators/deprecated.decorator';
import { Performance } from '@/lib/decorators/performance.decorator';
import { RateLimit } from '@/lib/decorators/rate-limit.decorator';
import { Retry, RetryHelpers } from '@/lib/decorators/retry.decorator';
import { Transaction } from '@/lib/decorators/transaction.decorator';
import { createValidationRule, Validate } from '@/lib/decorators/validate.decorator';
import { ExpectedDomainError } from '@/lib/errors/expected-domain-error';

const h = vi.hoisted(() => ({
  rateLimit: vi.fn(),
  create: vi.fn(),
  recordMetric: vi.fn(),
  startSession: vi.fn(),
  client: { startSession: vi.fn() } as { startSession: ReturnType<typeof vi.fn> } | null,
}));

vi.mock('@/lib/redis/redis-client', () => ({
  getRedisClient: () => ({ rateLimit: h.rateLimit }),
}));

vi.mock('@/repositories', () => ({
  getAuditLogRepository: () => ({ create: h.create }),
}));

vi.mock('@/lib/monitoring/advanced-monitoring', () => ({
  monitoringManager: { recordMetric: h.recordMetric },
}));

vi.mock('@/lib/mongodb', () => ({
  mongoClient: {
    then(onOk: (value: unknown) => unknown, onErr?: (reason: unknown) => unknown) {
      return Promise.resolve(h.client).then(onOk, onErr);
    },
  },
}));

const session = {
  startTransaction: vi.fn(),
  commitTransaction: vi.fn(),
  abortTransaction: vi.fn(),
  endSession: vi.fn(),
};

class Sample {
  @Deprecated()
  async ancien() {
    return 'ancien';
  }

  @Deprecated({ message: 'stop', since: '2.0.0', alternative: 'nouveau', log: false })
  async silencieux() {
    return 'ok';
  }

  @RateLimit({ maxRequests: 10, windowMs: 1000, enabled: false })
  async ouvert() {
    return 'ouvert';
  }

  @RateLimit({ maxRequests: 10, windowMs: 1500 })
  async compte(id: string) {
    return id;
  }

  @RateLimit({
    maxRequests: 10,
    windowMs: 1000,
    keyGenerator: (id: string) => `cle:${id}`,
    log: false,
  })
  async cle(id: string) {
    return id;
  }

  @Retry({ maxAttempts: 2, delay: 0, backoff: 'exponential' })
  async reprise() {
    return 'repris';
  }

  @Validate({
    rules: [{ paramIndex: 0, schema: z.string().min(2), paramName: 'nom' }, { paramIndex: 2, schema: z.string() }],
  })
  async valider(nom: string) {
    return nom;
  }

  @Validate({
    rules: [{ paramIndex: 0, schema: z.string().min(2) }],
    throwOnError: false,
    logErrors: false,
  })
  async souple(nom: string) {
    return nom;
  }

  @Authorize({ enabled: false })
  async libre() {
    return 'libre';
  }

  @Authorize({ roles: ['CSM'], log: false })
  async reserve() {
    return 'reserve';
  }

  @Authorize({ permissions: ['users:write'] })
  async droit() {
    return 'droit';
  }

  @Authorize({ checkOwnership: true })
  async proprietaire(id?: string) {
    return id;
  }

  @Audit({ eventType: 'SAMPLE', enabled: false })
  async sansAudit() {
    return 'sans';
  }

  @Audit({ eventType: 'SAMPLE', includeResult: true, log: false })
  async avecAudit(payload: { password: string; suite: Array<{ token: string }> }) {
    return { token: 'secret', ok: true, payload };
  }

  @Audit({ eventType: 'SAMPLE', includeArgs: false })
  async auditSansArgs() {
    return 'nu';
  }

  @Performance({ enabled: false })
  async direct() {
    return 'direct';
  }

  @Performance({ warningThreshold: 1000, errorThreshold: 5000, log: false, logMetrics: false })
  async mesure() {
    return 'mesure';
  }

  @Performance({ warningThreshold: 0, errorThreshold: 0 })
  async lent() {
    return 'lent';
  }

  @Performance({ warningThreshold: 0, errorThreshold: 60_000 })
  async moyen() {
    return 'moyen';
  }

  @Transaction({ enabled: false })
  async horsTransaction() {
    return 'hors';
  }

  @Transaction({ isolationLevel: 'read-uncommitted' })
  async lectureSale() {
    return 'sale';
  }

  @Transaction({ isolationLevel: 'repeatable-read', log: false })
  async lectureRepetee() {
    return 'repetee';
  }

  @Transaction({ isolationLevel: 'serializable' })
  async serie() {
    return 'serie';
  }

  @Transaction()
  async atomique() {
    return 'atomique';
  }
}

describe('décorateurs de garde', () => {
  beforeEach(() => {
    vi.mocked(auth).mockReset();
    vi.mocked(auth).mockResolvedValue(null as never);
    vi.mocked(Sentry.captureException).mockClear();
    vi.mocked(Sentry.captureMessage).mockClear();
    h.rateLimit.mockReset();
    h.create.mockReset();
    h.recordMetric.mockReset();
    h.create.mockResolvedValue(undefined);
    h.recordMetric.mockResolvedValue(undefined);
    h.client = { startSession: h.startSession };
    h.startSession.mockReset();
    h.startSession.mockReturnValue(session);
    session.startTransaction.mockReset();
    session.commitTransaction.mockReset();
    session.abortTransaction.mockReset();
    session.endSession.mockReset();
    session.commitTransaction.mockResolvedValue(undefined);
    session.abortTransaction.mockResolvedValue(undefined);
    session.endSession.mockResolvedValue(undefined);
  });

  it('signale une méthode dépréciée et laisse passer un décorateur sans méthode', async () => {
    await expect(new Sample().ancien()).resolves.toBe('ancien');
    expect(Sentry.captureMessage).toHaveBeenCalled();
    await expect(new Sample().silencieux()).resolves.toBe('ok');
    expect(Deprecated()({}, 'vide', {} as PropertyDescriptor)).toBeUndefined();
  });

  it('limite le débit, ouvre si Redis tombe, et refuse au-delà du quota', async () => {
    await expect(new Sample().ouvert()).resolves.toBe('ouvert');

    h.rateLimit.mockResolvedValueOnce({ allowed: true, remaining: 0, resetTime: 1 });
    await expect(new Sample().compte('u1')).resolves.toBe('u1');

    h.rateLimit.mockResolvedValueOnce({ allowed: false, remaining: 0, resetTime: 1 });
    await expect(new Sample().cle('u2')).rejects.toMatchObject({ statusCode: 429 });

    h.rateLimit.mockRejectedValueOnce(new Error('redis'));
    await expect(new Sample().compte('u3')).resolves.toBe('u3');

    expect(RateLimit({ maxRequests: 1, windowMs: 1000 })({}, 'vide', {} as PropertyDescriptor)).toBeUndefined();
  });

  it('réessaie selon le backoff et classe les erreurs retryables', async () => {
    let calls = 0;
    class Fragile {
      @Retry({ maxAttempts: 3, delay: 0, backoff: 'linear', backoffMultiplier: 2 })
      async linear() {
        calls += 1;
        if (calls < 3) throw new Error('timeout réseau');
        return 'ok';
      }

      @Retry({
        maxAttempts: 2,
        delay: 0,
        backoff: 'fixed',
        logRetries: false,
        shouldRetry: () => false,
      })
      async stop() {
        throw new Error('fatal');
      }

      @Retry({
        maxAttempts: 2,
        delay: 0,
        onRetry: () => {
          throw new Error('callback');
        },
      })
      async callback() {
        throw new Error('encore');
      }
    }

    class Expo {
      @Retry({ maxAttempts: 2, delay: 0, backoff: 'exponential', backoffMultiplier: 3 })
      async fois() {
        calls += 1;
        if (calls < 2) throw new Error('ETIMEDOUT');
        return 'expo';
      }
    }
    await expect(new Expo().fois()).resolves.toBe('expo');
    calls = 0;
    await expect(new Fragile().linear()).resolves.toBe('ok');
    await expect(new Fragile().stop()).rejects.toThrow('fatal');
    await expect(new Fragile().callback()).rejects.toThrow('encore');
    expect(Retry({})({}, 'vide', {} as PropertyDescriptor)).toBeUndefined();

    expect(RetryHelpers.retryOnNetworkError({ code: 'ECONNREFUSED' })).toBe(true);
    expect(RetryHelpers.retryOnNetworkError({ code: 'ETIMEDOUT' })).toBe(true);
    expect(RetryHelpers.retryOnNetworkError({ code: 'ENOTFOUND' })).toBe(true);
    expect(RetryHelpers.retryOnNetworkError({ message: 'network down' })).toBe(true);
    expect(RetryHelpers.retryOnNetworkError({ message: 'ECONNREFUSED' })).toBe(true);
    expect(RetryHelpers.retryOnNetworkError({ message: 'non' })).toBe(false);
    expect(RetryHelpers.retryOnServerError({ status: 503 })).toBe(true);
    expect(RetryHelpers.retryOnServerError({ response: { status: 500 } })).toBe(true);
    expect(RetryHelpers.retryOnServerError({ status: 404 })).toBe(false);
    expect(RetryHelpers.retryOnNetworkOrServerError({ status: 502 })).toBe(true);
    expect(RetryHelpers.neverRetryOn(['Validation'])({ name: 'Validation' })).toBe(false);
    expect(RetryHelpers.neverRetryOn(['Validation'])({ message: 'autre' })).toBe(true);
  });

  it('valide les arguments et garde le schéma tel quel', async () => {
    await expect(new Sample().valider('Ada')).resolves.toBe('Ada');
    await expect(new Sample().valider('A')).rejects.toThrow(/Validation failed/);
    await expect(new Sample().souple('A')).resolves.toBe('A');
    expect(Validate({ rules: [] })({}, 'vide', {} as PropertyDescriptor)).toBeUndefined();
    const schema = z.string();
    expect(createValidationRule(0, schema, 'nom')).toBe(schema);
  });

  it('autorise selon la session, le rôle, la permission et la ressource', async () => {
    await expect(new Sample().libre()).resolves.toBe('libre');

    await expect(new Sample().reserve()).rejects.toMatchObject({ statusCode: 401 });

    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1', roles: ['CSM'] } } as never);
    await expect(new Sample().reserve()).resolves.toBe('reserve');

    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1', roles: ['CLIENT'] } } as never);
    await expect(new Sample().reserve()).rejects.toMatchObject({ statusCode: 403 });

    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1', roles: ['SUPERADMIN'] } } as never);
    await expect(new Sample().reserve()).resolves.toBe('reserve');
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1', roles: ['ADMIN'] } } as never);
    await expect(new Sample().reserve()).resolves.toBe('reserve');

    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1', roles: ['CLIENT'], permissions: [] } } as never);
    await expect(new Sample().droit()).rejects.toMatchObject({ code: 'FORBIDDEN' });

    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1', roles: ['CLIENT'], permissions: ['users:write'] } } as never);
    await expect(new Sample().droit()).resolves.toBe('droit');

    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1', roles: ['CLIENT'] } } as never);
    await expect(new Sample().proprietaire('')).rejects.toMatchObject({ statusCode: 400 });
    await expect(new Sample().proprietaire('res-1')).resolves.toBe('res-1');

    class Panne {
      @Authorize()
      async casse() {
        throw new Error('métier');
      }
    }
    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1', roles: ['CLIENT'] } } as never);
    await expect(new Panne().casse()).rejects.toThrow('métier');
    vi.mocked(auth).mockRejectedValueOnce(new Error('hors scope'));
    await expect(new Panne().casse()).rejects.toThrow('hors scope');

    expect(Authorize()({}, 'vide', {} as PropertyDescriptor)).toBeUndefined();
  });

  it('écrit un audit, masque les secrets, et distingue un refus métier', async () => {
    await expect(new Sample().sansAudit()).resolves.toBe('sans');
    expect(h.create).not.toHaveBeenCalled();

    vi.mocked(auth).mockResolvedValue({ user: { id: 'u1', roles: ['ADMIN'] } } as never);
    await expect(new Sample().avecAudit({ password: 'secret', suite: [{ token: 't' }] })).resolves.toMatchObject({ ok: true });
    expect(h.create).toHaveBeenCalled();
    const saved = h.create.mock.calls[0]?.[0] as { metadata: { args: Array<{ password: string }> } } | undefined;
    expect(saved?.metadata.args[0]?.password).toBe('***MASKED***');

    h.create.mockRejectedValueOnce(new Error('audit down'));
    await expect(new Sample().auditSansArgs()).resolves.toBe('nu');

    class Rejet {
      @Audit({ eventType: 'REJET' })
      async metier() {
        throw new ExpectedDomainError('refusé');
      }

      @Audit({ eventType: 'PANNE', log: false })
      async panne() {
        throw new Error('cassé');
      }
    }
    await expect(new Rejet().metier()).rejects.toThrow('refusé');
    expect(Sentry.captureException).not.toHaveBeenCalled();
    h.create.mockRejectedValueOnce(new Error('audit down'));
    await expect(new Rejet().panne()).rejects.toThrow('cassé');
    expect(Sentry.captureException).toHaveBeenCalled();
    vi.mocked(auth).mockRejectedValue(new Error('hors scope'));
    await expect(new Rejet().metier()).rejects.toThrow('refusé');

    expect(Audit({ eventType: 'X' })({}, 'vide', {} as PropertyDescriptor)).toBeUndefined();
  });

  it('mesure une méthode rapide, lente, ou en échec', async () => {
    await expect(new Sample().direct()).resolves.toBe('direct');
    await expect(new Sample().mesure()).resolves.toBe('mesure');
    await expect(new Sample().lent()).resolves.toBe('lent');
    await expect(new Sample().moyen()).resolves.toBe('moyen');
    expect(Sentry.captureMessage).toHaveBeenCalled();

    h.recordMetric.mockRejectedValueOnce(new Error('métrique'));
    await expect(new Sample().lent()).resolves.toBe('lent');

    class Casse {
      @Performance()
      async casse() {
        throw new Error('boum');
      }
    }
    h.recordMetric.mockRejectedValueOnce(new Error('métrique'));
    await expect(new Casse().casse()).rejects.toThrow('boum');
    expect(Performance()({}, 'vide', {} as PropertyDescriptor)).toBeUndefined();
  });

  it('ouvre, valide et annule une transaction', async () => {
    await expect(new Sample().horsTransaction()).resolves.toBe('hors');
    await expect(new Sample().lectureSale()).resolves.toBe('sale');
    await expect(new Sample().lectureRepetee()).resolves.toBe('repetee');
    await expect(new Sample().serie()).resolves.toBe('serie');
    await expect(new Sample().atomique()).resolves.toBe('atomique');
    expect(session.commitTransaction).toHaveBeenCalled();

    h.client = null;
    await expect(new Sample().atomique()).rejects.toThrow(/not initialized/);

    h.client = { startSession: h.startSession };
    class Echoue {
      @Transaction({ timeout: 20, rollbackOnError: false, log: false })
      async bloque() {
        return new Promise(() => undefined);
      }

      @Transaction({ timeout: 20 })
      async rollback() {
        throw new Error('non');
      }
    }
    await expect(new Echoue().bloque()).rejects.toThrow(/timeout/);
    session.abortTransaction.mockRejectedValueOnce(new Error('abort'));
    await expect(new Echoue().rollback()).rejects.toThrow('non');
    expect(session.endSession).toHaveBeenCalled();
    expect(Transaction()({}, 'vide', {} as PropertyDescriptor)).toBeUndefined();
  });
});
