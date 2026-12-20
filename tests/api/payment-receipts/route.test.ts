/**
 * GET /api/payment-receipts
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { mockAuth, mockFindInvoices, mockFindById } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockFindInvoices: vi.fn(),
  mockFindById: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth: mockAuth }));
vi.mock('@/repositories', () => ({
  getInvoiceRepository: () => ({
    findInvoicesWithFilters: mockFindInvoices,
  }),
  getUserRepository: () => ({
    findById: mockFindById,
  }),
}));
vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
}));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

import { GET } from '@/app/api/payment-receipts/route';

describe('GET /api/payment-receipts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('répond 401 sans session', async () => {
    mockAuth.mockResolvedValue(null);
    const res = await GET(new NextRequest('http://localhost/api/payment-receipts'));
    expect(res.status).toBe(401);
  });

  it('retourne une liste vide de reçus', async () => {
    mockAuth.mockResolvedValue({ user: { id: 'user_1' } });
    mockFindInvoices.mockResolvedValue({
      data: [],
      total: 0,
      pagination: { page: 1, limit: 50, offset: 0, pages: 0, total: 0, hasNext: false, hasPrev: false },
    });

    const res = await GET(new NextRequest('http://localhost/api/payment-receipts'));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.receipts || json.data || []).toEqual([]);
    expect(mockFindInvoices).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user_1', status: 'PAID' }),
      expect.any(Object),
    );
  });

  it('assemble les reçus selon le prestataire, les articles et la date', async () => {
    mockAuth.mockResolvedValue({ user: { id: 'user_1' } });
    const paidAt = new Date('2026-03-01T00:00:00.000Z');
    const createdAt = new Date('2026-02-01T00:00:00.000Z');
    mockFindById.mockImplementation(async (id: string) => {
      if (id === 'casse') throw new Error('introuvable');
      if (id === 'vide') return { id: 'vide' };
      if (id === 'nom') return { _id: 'nom', firstName: 'Awa', lastName: 'Diop' };
      if (id === 'absent') return null;
      return { id, name: 'Clinique' };
    });
    mockFindInvoices.mockResolvedValue({
      data: [
        {
          id: 'in-1',
          invoiceNumber: 'F-1',
          amount: 20,
          metadata: { providerId: 'p1', paymentMethod: 'PayPal' },
          items: [{ description: 'Radio' }, { description: 'Bilan' }],
          paidAt,
          createdAt,
        },
        {
          _id: 'in-2',
          invoiceNumber: 'F-2',
          amount: 5,
          metadata: { providerId: 'nom', serviceName: 'Suivi' },
          createdAt,
        },
        {
          invoiceNumber: 'F-3',
          amount: 1,
          currency: 'XOF',
          metadata: { providerId: 'casse' },
          items: [],
          createdAt,
        },
        {
          id: 'in-4',
          invoiceNumber: 'F-4',
          amount: 2,
          metadata: { providerId: 'absent' },
          createdAt,
        },
        {
          id: 'in-5',
          invoiceNumber: 'F-5',
          amount: 3,
          metadata: { providerId: 'vide' },
          createdAt,
        },
      ],
      total: 5,
    });

    const res = await GET(new NextRequest('http://localhost/api/payment-receipts?page=2&limit=2&status=paid'));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.pagination).toMatchObject({ page: 2, limit: 2, total: 5, pages: 3 });
    expect(json.receipts[0]).toMatchObject({
      provider: 'Clinique',
      service: 'Radio',
      paymentMethod: 'PayPal',
      description: 'Radio, Bilan',
      downloadUrl: '/api/invoices/in-1/download',
    });
    expect(json.receipts[1].provider).toBe('Awa Diop');
    expect(json.receipts[1].service).toBe('Suivi');
    expect(json.receipts[1].date).toBe(createdAt.toISOString());
    expect(json.receipts[2].provider).toBe('Prestataire');
    expect(json.receipts[2].currency).toBe('XOF');
    expect(json.receipts[2].downloadUrl).toBe('');
    expect(json.receipts[3].provider).toBe('Prestataire');
    expect(json.receipts[4].provider).toBe('Prestataire');
  });

  it('répond 500 si le dépôt de factures échoue', async () => {
    mockAuth.mockResolvedValue({ user: { id: 'user_1' } });
    mockFindInvoices.mockRejectedValue(new Error('mongo'));
    const res = await GET(new NextRequest('http://localhost/api/payment-receipts?page=abc&limit=0'));
    expect(res.status).toBe(500);
  });
});
