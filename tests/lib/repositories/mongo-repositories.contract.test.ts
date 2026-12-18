// @vitest-environment node
/**
 * Contrat commun des repositories Mongo, sans base :
 * - une panne de la base remonte telle quelle et part dans Sentry ;
 * - rien trouvé : les lectures renvoient null ou une liste vide, les écritures
 *   qui exigent un document le signalent ;
 * - document trouvé : il est converti avec son identifiant.
 */
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { captureException } = vi.hoisted(() => ({ captureException: vi.fn() }));

vi.mock('@/lib/mongodb', async () => {
  const { fakeClient } = await import('./fake-mongo');
  return { mongoClient: Promise.resolve(fakeClient), default: vi.fn(), getCollection: vi.fn() };
});
vi.mock('@sentry/nextjs', () => ({ captureException }));
vi.mock('@/lib/logger', () => {
  const l = () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() });
  return { childLogger: l, logger: l() };
});
vi.mock('@/lib/decorators/log.decorator', () => ({
  Log: () => (_t: unknown, _k: string, d: PropertyDescriptor) => d,
}));
vi.mock('@/lib/decorators/performance.decorator', () => ({
  Performance: () => (_t: unknown, _k: string, d: PropertyDescriptor) => d,
}));
vi.mock('@/lib/decorators/cache.decorator', () => ({
  Cacheable: () => (_t: unknown, _k: string, d: PropertyDescriptor) => d,
  InvalidateCache: () => (_t: unknown, _k: string, d: PropertyDescriptor) => d,
}));

import { MongoAuditLogRepository } from '@/repositories/implementations/MongoAuditLogRepository';
import { MongoAvailabilityRuleRepository } from '@/repositories/implementations/MongoAvailabilityRuleRepository';
import { MongoBeneficiaryRepository } from '@/repositories/implementations/MongoBeneficiaryRepository';
import { MongoBookingRepository } from '@/repositories/implementations/MongoBookingRepository';
import { MongoComplaintRepository } from '@/repositories/implementations/MongoComplaintRepository';
import { MongoDataProcessingRecordRepository } from '@/repositories/implementations/MongoDataProcessingRecordRepository';
import { MongoDataSubjectRequestRepository } from '@/repositories/implementations/MongoDataSubjectRequestRepository';
import { MongoGDPRConsentRepository } from '@/repositories/implementations/MongoGDPRConsentRepository';
import { MongoHealthProviderRepository } from '@/repositories/implementations/MongoHealthProviderRepository';
import { MongoInvoiceRepository } from '@/repositories/implementations/MongoInvoiceRepository';
import { MongoKYCRepository } from '@/repositories/implementations/MongoKYCRepository';
import { MongoNotificationRepository } from '@/repositories/implementations/MongoNotificationRepository';
import { MongoNotificationTemplateRepository } from '@/repositories/implementations/MongoNotificationTemplateRepository';
import { MongoPCIAuditLogRepository } from '@/repositories/implementations/MongoPCIAuditLogRepository';
import { MongoPrescriptionRepository } from '@/repositories/implementations/MongoPrescriptionRepository';
import { MongoQuoteRepository } from '@/repositories/implementations/MongoQuoteRepository';
import { MongoServiceOptionRepository } from '@/repositories/implementations/MongoServiceOptionRepository';
import { MongoServiceRepository } from '@/repositories/implementations/MongoServiceRepository';
import { MongoSpecialityRepository } from '@/repositories/implementations/MongoSpecialityRepository';
import { MongoTeleconsultationRepository } from '@/repositories/implementations/MongoTeleconsultationRepository';
import { MongoTransactionRepository } from '@/repositories/implementations/MongoTransactionRepository';
import { MongoUserRepository } from '@/repositories/implementations/MongoUserRepository';

import { argsFor, dbError, publicMethods, reset } from './fake-mongo';

type Repo = Record<string, (...args: unknown[]) => Promise<unknown>>;

const REPOSITORIES: Array<[string, new () => object]> = [
  ['MongoAuditLogRepository', MongoAuditLogRepository],
  ['MongoAvailabilityRuleRepository', MongoAvailabilityRuleRepository],
  ['MongoBeneficiaryRepository', MongoBeneficiaryRepository],
  ['MongoBookingRepository', MongoBookingRepository],
  ['MongoComplaintRepository', MongoComplaintRepository],
  ['MongoDataProcessingRecordRepository', MongoDataProcessingRecordRepository],
  ['MongoDataSubjectRequestRepository', MongoDataSubjectRequestRepository],
  ['MongoGDPRConsentRepository', MongoGDPRConsentRepository],
  ['MongoHealthProviderRepository', MongoHealthProviderRepository],
  ['MongoInvoiceRepository', MongoInvoiceRepository],
  ['MongoKYCRepository', MongoKYCRepository],
  ['MongoNotificationRepository', MongoNotificationRepository],
  ['MongoNotificationTemplateRepository', MongoNotificationTemplateRepository],
  ['MongoPCIAuditLogRepository', MongoPCIAuditLogRepository],
  ['MongoPrescriptionRepository', MongoPrescriptionRepository],
  ['MongoQuoteRepository', MongoQuoteRepository],
  ['MongoServiceOptionRepository', MongoServiceOptionRepository],
  ['MongoServiceRepository', MongoServiceRepository],
  ['MongoSpecialityRepository', MongoSpecialityRepository],
  ['MongoTeleconsultationRepository', MongoTeleconsultationRepository],
  ['MongoTransactionRepository', MongoTransactionRepository],
  ['MongoUserRepository', MongoUserRepository],
];

/** Hachage de mot de passe ou création d'index : hors de ce contrat. */
const OUT_OF_CONTRACT = new Set([
  'MongoUserRepository.createWithPassword',
  'MongoUserRepository.verifyPassword',
  'MongoInvoiceRepository.ensurePaymentIntentIndex',
]);

/** Écritures qui exigent de retrouver le document : elles échouent si rien n'est trouvé. */
const REQUIRES_DOCUMENT: Record<string, RegExp> = {
  'MongoKYCRepository.updateDocumentStatus': /KYC not found/,
  'MongoServiceOptionRepository.update': /not found for update/,
  'MongoServiceRepository.update': /not found for update/,
  'MongoInvoiceRepository.findOrCreateForPayment': /./,
  'MongoAvailabilityRuleRepository.create': /./,
};

/** Relancent l'erreur sans la signaler à Sentry. */
const NO_SENTRY = new Set([
  'MongoBookingRepository.count',
  'MongoInvoiceRepository.count',
  'MongoInvoiceRepository.findOrCreateForPayment',
  'MongoUserRepository.count',
  'MongoUserRepository.findByEmail',
  'MongoUserRepository.findByRole',
  'MongoUserRepository.findByStatus',
]);

/** Construisent le document créé sans le relire en base. */
const CREATE_WITHOUT_REREAD = new Set([
  'MongoDataProcessingRecordRepository',
  'MongoDataSubjectRequestRepository',
  'MongoGDPRConsentRepository',
  'MongoPCIAuditLogRepository',
]);

const docId = new ObjectId();
const DOC = {
  _id: docId,
  status: 'ACTIVE',
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-02T00:00:00Z'),
};

function isPage(value: unknown): value is { data: unknown[] } {
  return Boolean(value && typeof value === 'object' && Array.isArray((value as { data?: unknown }).data));
}

function methodsOf(name: string, repo: object) {
  return publicMethods(repo).filter((m) => !OUT_OF_CONTRACT.has(`${name}.${m}`));
}

describe.each(REPOSITORIES)('%s', (name, Ctor) => {
  const repo = new Ctor() as unknown as Repo;
  const methods = methodsOf(name, repo);

  beforeEach(() => {
    captureException.mockClear();
  });

  it('expose des méthodes publiques', () => {
    expect(methods.length).toBeGreaterThan(3);
  });

  it.each(methods)('%s : une panne de la base remonte et part dans Sentry', async (method) => {
    reset('fail');
    await expect(repo[method]!(...argsFor(repo[method]!))).rejects.toBeDefined();
    if (NO_SENTRY.has(`${name}.${method}`)) {
      expect(captureException).not.toHaveBeenCalled();
    } else {
      expect(captureException).toHaveBeenCalled();
    }
  });

  it.each(methods)('%s : rien trouvé', async (method) => {
    reset('empty');
    const call = repo[method]!(...argsFor(repo[method]!));
    const rereadsCreated = method === 'create' && !CREATE_WITHOUT_REREAD.has(name);
    const expectedFailure = REQUIRES_DOCUMENT[`${name}.${method}`] ?? (rereadsCreated ? /Failed to create/ : null);
    if (expectedFailure) {
      await expect(call).rejects.toThrow(expectedFailure);
      return;
    }
    const value = await call;
    if (/^find(ById|One)$/.test(method)) expect(value).toBeNull();
    if (Array.isArray(value)) expect(value).toEqual([]);
    if (isPage(value)) expect(value.data).toEqual([]);
    expect(captureException).not.toHaveBeenCalled();
  });

  it.each(methods)('%s : document trouvé', async (method) => {
    reset('doc', DOC);
    const value = await repo[method]!(...argsFor(repo[method]!));
    const createsFreshId = method === 'create' && CREATE_WITHOUT_REREAD.has(name);
    if (/^(findById|findOne|create)$/.test(method) && !createsFreshId) {
      expect(JSON.stringify(value)).toContain(docId.toHexString());
    }
    if (isPage(value)) expect(value.data.length).toBeGreaterThan(0);
    expect(captureException).not.toHaveBeenCalled();
  });
});

it('la panne propagée est bien l’erreur de la base', async () => {
  reset('fail');
  await expect(new MongoTeleconsultationRepository().findById(new ObjectId().toHexString())).rejects.toBe(dbError);
});
