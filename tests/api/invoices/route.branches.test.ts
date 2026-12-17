/**
 * Branches restantes de GET/POST /api/invoices.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  findInvoicesWithFilters: vi.fn(),
  createInvoice: vi.fn(),
  getInvoiceById: vi.fn(),
  filters: {} as Record<string, unknown>,
  pagination: { page: 1, limit: 20 } as { page?: number; limit?: number } | undefined,
  sort: { createdAt: -1 } as Record<string, number> | undefined,
  dueDateAsDate: false,
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/builders', () => ({
  InvoiceQueryBuilder: class {
    byUser(id: string) {
      h.filters['userId'] = id;
      return this;
    }
    byStatus(status: string) {
      h.filters['status'] = status;
      return this;
    }
    page() {
      return this;
    }
    build() {
      return { filters: { ...h.filters }, pagination: h.pagination, sort: h.sort };
    }
  },
}));
vi.mock('@/repositories', () => ({
  getInvoiceRepository: () => ({ findInvoicesWithFilters: h.findInvoicesWithFilters }),
}));
vi.mock('@/facades', () => ({
  invoiceFacade: { createInvoice: (data: unknown) => h.createInvoice(data) },
}));
vi.mock('@/services/invoice/invoice.service', () => ({
  invoiceService: { getInvoiceById: (id: string) => h.getInvoiceById(id) },
}));
vi.mock('@/lib/api/error-handler', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/error-handler')>('@/lib/api/error-handler');
  return {
    ...actual,
    validateBody: (body: Record<string, unknown>) => {
      if (h.dueDateAsDate && body['dueDate']) body['dueDate'] = new Date('2026-03-01T00:00:00.000Z');
      return body;
    },
  };
});

import { GET, POST } from '@/app/api/invoices/route';

function session(roles?: string[]) {
  const user: { id: string; roles?: string[] } = { id: 'admin-1' };
  if (roles) user.roles = roles;
  h.auth.mockResolvedValue({ user });
}

function get(url: string) {
  return GET(new NextRequest(url));
}

function post(body: Record<string, unknown>) {
  return POST(
    new NextRequest('http://localhost/api/invoices', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

const item = { description: 'Soin', quantity: 2, unitPrice: 10, total: 15 };

beforeEach(() => {
  vi.clearAllMocks();
  h.filters = {};
  h.pagination = { page: 1, limit: 20 };
  h.sort = { createdAt: -1 };
  h.dueDateAsDate = false;
  session(['ADMIN']);
  h.findInvoicesWithFilters.mockResolvedValue({
    data: [],
    total: 0,
    pagination: { page: 1, limit: 20 },
  });
  h.createInvoice.mockResolvedValue({
    success: true,
    invoiceId: 'inv-1',
    emailSent: true,
    notificationSent: false,
  });
  h.getInvoiceById.mockResolvedValue({ id: 'inv-1', amount: 15 });
});

describe('GET /api/invoices — branches', () => {
  it('retombe sur la pagination et le tri par défaut', async () => {
    h.pagination = undefined;
    h.sort = undefined;
    session(['SUPERADMIN']);
    const res = await get('http://localhost/api/invoices?status=PAID&page=0&limit=0');
    expect(res.status).toBe(200);
    expect(h.findInvoicesWithFilters).toHaveBeenCalledWith(
      { status: 'PAID' },
      expect.objectContaining({ page: 0, limit: 20, offset: 0, sort: { createdAt: -1 } }),
    );
  });

  it('utilise la page du builder quand elle vaut zéro et laisse le tri fourni', async () => {
    session(['CUSTOMER']);
    h.pagination = { page: 0, limit: 0 };
    h.sort = { amount: -1 };
    const res = await get('http://localhost/api/invoices');
    expect(res.status).toBe(200);
    const options = h.findInvoicesWithFilters.mock.calls[0]?.[1] as { page: number; limit: number; sort: unknown };
    expect(options.page).toBe(1);
    expect(options.limit).toBe(20);
    expect(options.sort).toEqual({ amount: -1 });
    expect(h.filters['userId']).toBe('admin-1');
  });

  it('refuse une session sans identifiant', async () => {
    h.auth.mockResolvedValueOnce(null);
    expect((await get('http://localhost/api/invoices')).status).toBe(401);
    h.auth.mockResolvedValueOnce({ user: {} });
    expect((await get('http://localhost/api/invoices')).status).toBe(401);
  });
});

describe('POST /api/invoices — branches', () => {
  it('reprend chaque champ optionnel, un total d’item et une date objet', async () => {
    h.dueDateAsDate = true;
    const res = await post({
      customerId: 'cust-1',
      items: [item, { description: 'Acte', quantity: 1, unitPrice: 5 }],
      currency: 'XOF',
      tax: 2,
      transactionId: 'tx-1',
      bookingId: 'book-1',
      dueDate: '2026-03-01T00:00:00.000Z',
      billingAddress: { street: '1 rue', city: 'Dakar', country: 'SN', postalCode: '10000' },
      providerId: 'prov-1',
      issueDate: '2026-02-01T00:00:00.000Z',
      notes: 'note',
      metadata: { source: 'admin' },
      sendEmail: false,
      sendNotification: false,
      recipientEmail: 'ada@exemple.fr',
    });
    expect(res.status).toBe(200);
    const data = h.createInvoice.mock.calls[0]?.[0] as {
      amount: number;
      currency: string;
      tax: number;
      dueDate: Date;
      items: Array<{ total: number }>;
      sendEmail: boolean;
      metadata: Record<string, unknown>;
    };
    expect(data.amount).toBe(20);
    expect(data.currency).toBe('XOF');
    expect(data.tax).toBe(2);
    expect(data.dueDate).toBeInstanceOf(Date);
    expect(data.items[1]?.total).toBe(5);
    expect(data.sendEmail).toBe(false);
    expect(data.metadata['providerId']).toBe('prov-1');
    expect(data.metadata['notes']).toBe('note');
    expect(data.metadata['issueDate']).toBeInstanceOf(Date);
  });

  it('applique les valeurs par défaut et un superadmin', async () => {
    session(['SUPERADMIN']);
    const res = await post({
      customerId: 'cust-1',
      items: [{ description: 'Acte', quantity: 1, unitPrice: 8, total: 8 }],
      dueDate: '2026-04-01T00:00:00.000Z',
    });
    expect(res.status).toBe(200);
    const data = h.createInvoice.mock.calls[0]?.[0] as {
      currency: string;
      tax: number;
      sendEmail: boolean;
      sendNotification: boolean;
      metadata: Record<string, unknown>;
    };
    expect(data.currency).toBe('EUR');
    expect(data.tax).toBe(0);
    expect(data.sendEmail).toBe(true);
    expect(data.sendNotification).toBe(true);
    expect(data.metadata['issueDate']).toBeInstanceOf(Date);
    expect(data.metadata['providerId']).toBeUndefined();
  });

  it('refuse les rôles absents et les créations incomplètes', async () => {
    session();
    expect((await post({ customerId: 'cust-1', items: [item] })).status).toBe(403);

    session(['ADMIN']);
    h.createInvoice.mockResolvedValueOnce({ success: true });
    expect((await post({ customerId: 'cust-1', items: [item] })).status).toBe(400);

    h.createInvoice.mockResolvedValueOnce({ success: false });
    expect((await post({ customerId: 'cust-1', items: [item] })).status).toBe(400);

    h.createInvoice.mockResolvedValueOnce({ success: true, invoiceId: 'inv-2' });
    h.getInvoiceById.mockResolvedValueOnce(null);
    expect((await post({ customerId: 'cust-1', items: [item] })).status).toBe(404);
  });
});
