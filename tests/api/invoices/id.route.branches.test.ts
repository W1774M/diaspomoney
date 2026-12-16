/**
 * Branches restantes de GET/PUT/DELETE /api/invoices/[id].
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { ROLES } from '@/lib/constants';

const ID = '507f1f77bcf86cd799439011';

const h = vi.hoisted(() => {
  const lean = vi.fn();
  const findById = vi.fn(() => ({ lean }));
  return {
    auth: vi.fn(),
    getInvoiceById: vi.fn(),
    updateInvoice: vi.fn(),
    deleteInvoice: vi.fn(),
    findById,
    findByIdAndUpdate: vi.fn(),
    lean,
    invalidateAppCache: vi.fn(),
    dbConnect: vi.fn(async () => undefined),
  };
});

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/services/invoice/invoice.service', () => ({
  invoiceService: {
    getInvoiceById: (id: string) => h.getInvoiceById(id),
    updateInvoice: (id: string, data: Record<string, unknown>) => h.updateInvoice(id, data),
    deleteInvoice: (id: string) => h.deleteInvoice(id),
  },
}));
vi.mock('@/lib/mongodb', () => ({ default: () => h.dbConnect() }));
vi.mock('@/models/Invoice', () => ({
  default: {
    findById: () => h.findById(),
    findByIdAndUpdate: (id: unknown, update: unknown, options: unknown) =>
      h.findByIdAndUpdate(id, update, options),
  },
}));
vi.mock('@/lib/cache/redis', () => ({
  invalidateAppCache: (prefix: string) => h.invalidateAppCache(prefix),
}));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { DELETE, GET, PUT } from '@/app/api/invoices/[id]/route';

function session(roles?: string[], id = 'user-1') {
  const user: Record<string, unknown> = { id };
  if (roles) user['roles'] = roles;
  h.auth.mockResolvedValue({ user } as never);
}

function invoice(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    userId: 'user-1',
    invoiceNumber: 'INV-1',
    amount: 40,
    currency: 'EUR',
    status: 'DRAFT',
    items: [{ description: 'Soin', quantity: 1, unitPrice: 40, total: 40 }],
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    dueDate: new Date('2026-02-01T00:00:00.000Z'),
    paidAt: new Date('2026-01-15T00:00:00.000Z'),
    metadata: { providerId: 'meta-prov', notes: 'meta' },
    ...overrides,
  };
}

function get(id = ID, headers?: Record<string, string>) {
  const request = headers
    ? new NextRequest(`http://localhost/api/invoices/${id}`, { headers })
    : new NextRequest(`http://localhost/api/invoices/${id}`);
  return GET(request, { params: { id } });
}

function put(body: unknown, id = ID) {
  return PUT(
    new NextRequest(`http://localhost/api/invoices/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-request-id': 'req-inv' },
      body: JSON.stringify(body),
    }),
    { params: { id } },
  );
}

function del(params: { id: string } | Promise<{ id: string }> = { id: ID }) {
  return DELETE(new NextRequest(`http://localhost/api/invoices/${ID}`, { method: 'DELETE' }), { params });
}

const item = { description: 'Soin', quantity: 1, unitPrice: 10, total: 10 };

describe('GET /api/invoices/[id] — branches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session([ROLES.CUSTOMER]);
    h.getInvoiceById.mockResolvedValue(invoice());
    h.lean.mockResolvedValue({
      providerId: 'doc-prov',
      notes: 'doc-notes',
      issueDate: '2026-01-03',
      dueDate: '2026-03-01',
      paidDate: '2026-01-20',
      paymentDate: '2026-01-21',
    });
  });

  it('refuse l’accès anonyme, inconnu ou non propriétaire', async () => {
    h.auth.mockResolvedValue(null as never);
    expect((await get()).status).toBe(401);
    h.auth.mockResolvedValue({ user: {} } as never);
    expect((await get()).status).toBe(401);
    session();
    expect((await get('bad-id')).status).toBe(400);
    h.getInvoiceById.mockResolvedValue(invoice({ userId: 'other' }));
    expect((await get()).status).toBe(403);
    h.auth.mockResolvedValue({ user: { id: 'stranger' } } as never);
    expect((await get()).status).toBe(403);
  });

  it('laisse passer le propriétaire, un admin et un superadmin', async () => {
    const owner = await (await get(ID, { 'x-request-id': 'req-get' })).json();
    expect(owner.invoice.providerId).toBe('doc-prov');
    expect(owner.invoice.notes).toBe('doc-notes');
    expect(owner.invoice.currency).toBe('EUR');

    session([ROLES.ADMIN], 'admin-1');
    h.getInvoiceById.mockResolvedValue(invoice({ userId: 'client' }));
    expect((await get()).status).toBe(200);

    session([ROLES.SUPERADMIN], 'root');
    expect((await get()).status).toBe(200);
  });

  it('complète les champs absents du document ou de la facture', async () => {
    h.lean.mockResolvedValue(null);
    h.getInvoiceById.mockResolvedValue(invoice({
      id: undefined,
      _id: 'legacy-id',
      currency: undefined,
      items: undefined,
      dueDate: undefined,
      paidAt: undefined,
      metadata: { providerId: 'meta-prov', notes: 'meta' },
    }));
    const fromMeta = await (await get()).json();
    expect(fromMeta.invoice._id).toBe('legacy-id');
    expect(fromMeta.invoice.providerId).toBe('meta-prov');
    expect(fromMeta.invoice.notes).toBe('meta');
    expect(fromMeta.invoice.currency).toBe('EUR');
    expect(fromMeta.invoice.items).toEqual([]);
    expect(fromMeta.invoice.issueDate).toBeTruthy();

    h.getInvoiceById.mockResolvedValue(invoice({
      id: undefined,
      _id: undefined,
      metadata: {},
      dueDate: undefined,
      paidAt: undefined,
    }));
    h.lean.mockResolvedValue({ dueDate: '2026-04-01', paidDate: '2026-04-02', paymentDate: '2026-04-03' });
    const fromDoc = await (await get()).json();
    expect(fromDoc.invoice._id).toBe(ID);
    expect(fromDoc.invoice.providerId).toBe('');
    expect(fromDoc.invoice.dueDate).toBe('2026-04-01');
    expect(fromDoc.invoice.paidDate).toBe('2026-04-02');
    expect(fromDoc.invoice.paymentDate).toBe('2026-04-03');
  });

  it('répond 404 ou 500 si la lecture échoue', async () => {
    h.getInvoiceById.mockRejectedValueOnce(new Error('Facture non trouvée'));
    expect((await get()).status).toBe(404);
    h.getInvoiceById.mockRejectedValueOnce(new Error('db'));
    expect((await get()).status).toBe(500);
    h.getInvoiceById.mockRejectedValueOnce('panne' as never);
    expect((await get()).status).toBe(500);
  });
});

describe('PUT /api/invoices/[id] — branches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session([ROLES.ADMIN]);
    h.updateInvoice.mockResolvedValue({ id: ID });
    h.getInvoiceById.mockResolvedValue(invoice());
    h.lean.mockResolvedValue({
      invoiceNumber: 'INV-DOC',
      providerId: 'doc-prov',
      status: 'PAID',
      issueDate: '2026-01-03',
      dueDate: '2026-03-01',
      paidDate: '2026-01-20',
      paymentDate: '2026-01-21',
      notes: 'doc-notes',
    });
  });

  it('refuse sans session, sans rôle admin ou avec un id invalide', async () => {
    h.auth.mockResolvedValue(null as never);
    expect((await put({ amount: 10 })).status).toBe(401);
    h.auth.mockResolvedValue({ user: { id: 'u' } } as never);
    expect((await put({ amount: 10 })).status).toBe(403);
    session([ROLES.CUSTOMER]);
    expect((await put({ amount: 10 })).status).toBe(403);
    session([ROLES.SUPERADMIN]);
    expect((await put({ amount: 10 }, 'bad-id')).status).toBe(400);
  });

  it('met à jour les champs principaux et les champs Mongo supplémentaires', async () => {
    const res = await put({
      amount: 10,
      currency: 'XOF',
      items: [item],
      tax: 2,
      dueDate: '2026-06-01T00:00:00.000Z',
      invoiceNumber: 'INV-9',
      status: 'PAID',
      issueDate: '2026-01-04T00:00:00.000Z',
      paidDate: '2026-01-05T00:00:00.000Z',
      notes: '',
      providerId: 'prov-9',
    });
    expect(res.status).toBe(200);
    expect(h.updateInvoice).toHaveBeenCalledWith(
      ID,
      expect.objectContaining({
        amount: 10,
        currency: 'XOF',
        tax: 2,
        dueDate: expect.any(Date),
      }),
    );
    expect(h.findByIdAndUpdate).toHaveBeenCalled();
    expect(h.invalidateAppCache).toHaveBeenCalledWith('InvoiceRepository');
    const body = await res.json();
    expect(body.invoice.invoiceNumber).toBe('INV-DOC');
    expect(body.invoice.providerId).toBe('doc-prov');
    expect(body.invoice.status).toBe('PAID');
    expect(body.invoice.notes).toBe('doc-notes');

    h.findByIdAndUpdate.mockClear();
    h.invalidateAppCache.mockClear();
    const onlyAmount = await put({ amount: 12 });
    expect(onlyAmount.status).toBe(200);
    expect(h.findByIdAndUpdate).not.toHaveBeenCalled();
    expect(h.invalidateAppCache).not.toHaveBeenCalled();
    const update = h.updateInvoice.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(update).toEqual({ amount: 12 });
  });

  it('accepte des dates objet et retombe sur la facture si Mongo ne renvoie rien', async () => {
    const due = new Date('2026-07-01T00:00:00.000Z');
    const issued = new Date('2026-07-02T00:00:00.000Z');
    const paid = new Date('2026-07-03T00:00:00.000Z');
    const request = new NextRequest(`http://localhost/api/invoices/${ID}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    vi.spyOn(request, 'json').mockResolvedValue({ dueDate: due, issueDate: issued, paidDate: paid, notes: 'saisie' });
    h.lean.mockResolvedValue(null);
    h.getInvoiceById.mockResolvedValue(invoice({
      id: undefined,
      _id: undefined,
      currency: undefined,
      items: undefined,
      dueDate: undefined,
      paidAt: undefined,
      invoiceNumber: 'INV-FINAL',
      status: 'PENDING',
    }));
    const res = await PUT(request, { params: { id: ID } });
    expect(res.status).toBe(200);
    const sent = h.updateInvoice.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(sent['dueDate']).toEqual(due);
    const extra = h.findByIdAndUpdate.mock.calls.at(-1)?.[1] as { $set: Record<string, unknown> };
    expect(extra.$set['issueDate']).toEqual(issued);
    expect(extra.$set['paidDate']).toEqual(paid);
    expect(extra.$set['notes']).toBe('saisie');
    const body = await res.json();
    expect(body.invoice._id).toBe(ID);
    expect(body.invoice.currency).toBe('EUR');
    expect(body.invoice.items).toEqual([]);
    expect(body.invoice.invoiceNumber).toBe('INV-FINAL');
    expect(body.invoice.providerId).toBe('');
    expect(body.invoice.notes).toBe('saisie');
    expect(body.invoice.status).toBe('PENDING');
  });

  it('répond 404 ou 500', async () => {
    h.updateInvoice.mockRejectedValueOnce(new Error('Facture non trouvée'));
    expect((await put({ amount: 1 })).status).toBe(404);
    h.updateInvoice.mockRejectedValueOnce(new Error('db'));
    expect((await put({ amount: 1 })).status).toBe(500);
    h.getInvoiceById.mockRejectedValueOnce('panne' as never);
    expect((await put({ amount: 1 })).status).toBe(500);
  });
});

describe('DELETE /api/invoices/[id] — branches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session([ROLES.SUPERADMIN]);
    h.getInvoiceById.mockResolvedValue({ id: ID, status: 'DRAFT' });
    h.deleteInvoice.mockResolvedValue(true);
  });

  it('supprime via une promesse de params, ou mappe les erreurs restantes', async () => {
    expect((await del(Promise.resolve({ id: ID }))).status).toBe(200);

    h.auth.mockResolvedValue({ user: { id: 'u' } } as never);
    expect((await del()).status).toBe(403);

    session([ROLES.ADMIN]);
    h.getInvoiceById.mockRejectedValueOnce(new Error('Document non trouvée'));
    expect((await del()).status).toBe(404);

    h.deleteInvoice.mockRejectedValueOnce('panne' as never);
    h.getInvoiceById.mockResolvedValue({ id: ID, status: 'DRAFT' });
    const raw = await del();
    expect(raw.status).toBe(500);
    expect((await raw.json()).error).toBe('Erreur lors de la suppression de la facture');
  });
});
