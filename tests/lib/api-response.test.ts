// @vitest-environment node
/**
 * lib/api/response : constructeurs de réponses de succès et d'erreur, et gardes de type.
 */
import { describe, expect, it } from 'vitest';

import {
  createErrorResponse,
  createListResponse,
  createPaginatedResponse,
  createResourceResponse,
  createSuccessResponse,
  isErrorResponse,
  isSuccessResponse,
} from '@/lib/api/response';

const extras = { message: 'ok', metadata: { source: 'test' } };

describe('lib/api/response', () => {
  it('construit une réponse de succès avec ou sans options', () => {
    expect(createSuccessResponse()).toEqual({ success: true });
    expect(createSuccessResponse(null)).toEqual({ success: true, data: null });
    const pagination = { page: 1, limit: 10, total: 3, totalPages: 1 };
    expect(createSuccessResponse({ id: 1 }, { ...extras, pagination })).toEqual({
      success: true,
      data: { id: 1 },
      message: 'ok',
      pagination,
      metadata: { source: 'test' },
    });
  });

  it('calcule pages et suite d’une réponse paginée', () => {
    expect(createPaginatedResponse([1, 2], { page: 1, limit: 2, total: 5 })).toEqual({
      success: true,
      data: [1, 2],
      pagination: { page: 1, limit: 2, total: 5, totalPages: 3, hasMore: true },
    });
    expect(createPaginatedResponse([5], { page: 3, limit: 2, total: 5 }, extras)).toMatchObject({
      pagination: { totalPages: 3, hasMore: false },
      message: 'ok',
      metadata: { source: 'test' },
    });
  });

  it('construit liste et ressource', () => {
    expect(createListResponse(['a'])).toEqual({ success: true, data: ['a'] });
    expect(createListResponse(['a'], extras)).toEqual({ success: true, data: ['a'], ...extras });
    expect(createResourceResponse({ id: 'r' })).toEqual({ success: true, data: { id: 'r' } });
    expect(createResourceResponse({ id: 'r' }, extras)).toEqual({ success: true, data: { id: 'r' }, ...extras });
  });

  it('construit une erreur avec 500 par défaut', async () => {
    const plain = createErrorResponse('Panne');
    expect(plain.status).toBe(500);
    expect(await plain.json()).toEqual({ success: false, error: 'Panne' });

    const detailed = createErrorResponse('Invalide', {
      code: 'VALIDATION',
      details: 0,
      requestId: 'req-1',
      statusCode: 422,
    });
    expect(detailed.status).toBe(422);
    expect(await detailed.json()).toEqual({
      success: false,
      error: 'Invalide',
      code: 'VALIDATION',
      details: 0,
      requestId: 'req-1',
    });
  });

  it('distingue succès et erreur', () => {
    expect(isSuccessResponse({ success: true })).toBe(true);
    expect(isSuccessResponse({ success: false, error: 'x' })).toBe(false);
    expect(isErrorResponse({ success: false, error: 'x' })).toBe(true);
    expect(isErrorResponse({ success: true })).toBe(false);
  });
});
