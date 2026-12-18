/**
 * Branches restantes de BTPFacade.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const passThrough = () => (_t: unknown, _k: string, d: PropertyDescriptor) => d;
  return {
    passThrough,
    searchProperties: vi.fn(async () => ({ properties: [] })),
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
vi.mock('@/services/btp/btp.service', () => ({
  btpService: {
    searchProperties: h.searchProperties,
    searchContractors: vi.fn(),
    createConstructionProject: vi.fn(),
  },
}));
vi.mock('@/facades/quote.facade', () => ({
  quoteFacade: { createQuote: h.createQuote },
}));

import { BTPFacade, btpFacade } from '@/facades/btp.facade';

describe('BTPFacade — branches restantes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.searchProperties.mockResolvedValue({ properties: [] });
    h.createQuote.mockResolvedValue({ success: true, quote: { id: 'q1' } });
  });

  it('réutilise le singleton et lit userId depuis metadata', async () => {
    expect(BTPFacade.getInstance()).toBe(btpFacade);
    const result = await btpFacade.executeOperation({
      operation: 'searchProperties',
      data: { city: 'Dakar' },
      metadata: { userId: 'meta-user' },
    } as never);
    expect(result.success).toBe(true);
  });

  it('échoue createQuote avec et sans message d’erreur', async () => {
    h.createQuote.mockResolvedValueOnce({ success: false, error: 'CRM down' } as never);
    const withMsg = await btpFacade.executeOperation({
      operation: 'createQuote',
      data: { projectType: 'rénovation' },
      userId: 'u1',
    });
    expect(withMsg.success).toBe(false);
    expect(withMsg.error).toBe('CRM down');

    h.createQuote.mockResolvedValueOnce({ success: false } as never);
    const noMsg = await btpFacade.executeOperation({
      operation: 'createQuote',
      data: { projectType: 'rénovation' },
      userId: 'u1',
    });
    expect(noMsg.success).toBe(false);
    expect(noMsg.error).toContain('Quote creation failed');
  });

  it('retombe sur un message générique si l’erreur n’a pas de message', async () => {
    h.searchProperties.mockRejectedValueOnce({ code: 'X' });
    const result = await btpFacade.executeOperation({
      operation: 'searchProperties',
      data: {},
      metadata: { userId: 'from-meta' },
    } as never);
    expect(result.success).toBe(false);
    expect(result.error).toContain('Erreur lors de l\'exécution');
    expect(h.capture).toHaveBeenCalled();
  });
});
