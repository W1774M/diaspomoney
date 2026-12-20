/**
 * Branches restantes de EducationFacade.
 * getInstance déjà instancié : branche « instance existante » via 2e appel.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const passThrough = () => (_t: unknown, _k: string, d: PropertyDescriptor) => d;
  return {
    passThrough,
    searchSchools: vi.fn(async () => ({ schools: [] })),
    enrollStudent: vi.fn(async () => ({ enrollmentId: 'e1' })),
    payTuition: vi.fn(async () => ({ paymentId: 'p1' })),
    createQuote: vi.fn(async () => ({ success: true, quote: { id: 'q1' } })),
    capture: vi.fn(),
  };
});

vi.mock('@/lib/decorators/log.decorator', () => ({ Log: h.passThrough }));
vi.mock('@/lib/decorators/validate.decorator', () => ({ Validate: h.passThrough }));
vi.mock('@/lib/decorators/audit.decorator', () => ({ Audit: h.passThrough }));
vi.mock('@/lib/decorators/performance.decorator', () => ({ Performance: h.passThrough }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@sentry/nextjs', () => ({
  captureException: (...args: unknown[]) => h.capture(...args),
}));
vi.mock('@/services/education/education.service', () => ({
  educationService: {
    searchSchools: h.searchSchools,
    enrollStudent: h.enrollStudent,
    payTuition: h.payTuition,
  },
}));
vi.mock('@/facades/quote.facade', () => ({
  quoteFacade: { createQuote: h.createQuote },
}));

import { EducationFacade, educationFacade } from '@/facades/education.facade';

describe('EducationFacade — branches restantes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.searchSchools.mockResolvedValue({ schools: [] });
    h.enrollStudent.mockResolvedValue({ enrollmentId: 'e1' });
    h.createQuote.mockResolvedValue({ success: true, quote: { id: 'q1' } });
  });

  it('réutilise le singleton et lit userId depuis metadata', async () => {
    expect(EducationFacade.getInstance()).toBe(educationFacade);
    const result = await educationFacade.executeOperation({
      operation: 'searchSchools',
      data: { city: 'Dakar' },
      metadata: { userId: 'meta-user' },
    } as never);
    expect(result.success).toBe(true);
  });

  it('utilise l’année académique par défaut si absente', async () => {
    await educationFacade.executeOperation({
      operation: 'enrollStudent',
      data: {
        studentData: { firstName: 'A' },
        schoolId: 's1',
        programId: 'p1',
      },
      userId: 'u1',
    });
    expect(h.enrollStudent).toHaveBeenCalledWith(
      { firstName: 'A' },
      's1',
      'p1',
      expect.stringMatching(/^\d{4}$/),
    );
  });

  it('échoue createInquiry avec et sans message d’erreur', async () => {
    h.createQuote.mockResolvedValueOnce({ success: false, error: 'CRM down' } as never);
    const withMsg = await educationFacade.executeOperation({
      operation: 'createInquiry',
      data: { question: 'Q' },
      userId: 'u1',
    });
    expect(withMsg.success).toBe(false);
    expect(withMsg.error).toBe('CRM down');

    h.createQuote.mockResolvedValueOnce({ success: false } as never);
    const noMsg = await educationFacade.executeOperation({
      operation: 'createInquiry',
      data: { question: 'Q' },
      userId: 'u1',
    });
    expect(noMsg.success).toBe(false);
    expect(noMsg.error).toContain('Inquiry creation failed');
  });

  it('retombe sur un message générique si l’erreur n’a pas de message', async () => {
    h.searchSchools.mockRejectedValueOnce({ code: 'X' });
    const result = await educationFacade.executeOperation({
      operation: 'searchSchools',
      data: {},
      metadata: { userId: 'from-meta' },
    } as never);
    expect(result.success).toBe(false);
    expect(result.error).toContain('Erreur lors de l\'exécution');
    expect(h.capture).toHaveBeenCalled();
  });
});
