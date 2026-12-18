/**
 * Branches restantes de POST /api/invoices/[id]/send-email.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const ID = 'inv-1';

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  getInvoiceById: vi.fn(),
  findById: vi.fn(),
  generateInvoicePDF: vi.fn(),
  sendEmail: vi.fn(),
  captureException: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/services/invoice/invoice.service', () => ({
  invoiceService: { getInvoiceById: (id: string) => h.getInvoiceById(id) },
}));
vi.mock('@/services/invoice/pdf-generator.service', () => ({
  PDFGeneratorService: { getInstance: () => ({ generateInvoicePDF: h.generateInvoicePDF }) },
}));
vi.mock('@/repositories', () => ({
  getUserRepository: () => ({ findById: (id: string) => h.findById(id) }),
}));
vi.mock('@/lib/email/resend', () => ({ sendEmail: (payload: unknown) => h.sendEmail(payload) }));
vi.mock('@sentry/nextjs', () => ({ captureException: (error: unknown, extra: unknown) => h.captureException(error, extra) }));

import { POST } from '@/app/api/invoices/[id]/send-email/route';

type Invoice = Record<string, unknown>;
type User = Record<string, unknown> | null;

function post(invoiceId = ID, requestId?: string) {
  const headers = new Headers();
  if (requestId) headers.set('x-request-id', requestId);
  return POST(new NextRequest(`http://localhost/api/invoices/${invoiceId}/send-email`, { method: 'POST', headers }), {
    params: { id: invoiceId },
  });
}

function sentHtml(): string {
  const payload = h.sendEmail.mock.calls.at(-1)?.[0] as { html?: string; text?: string } | undefined;
  return `${payload?.html ?? ''}\n${payload?.text ?? ''}`;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue({ user: { id: 'owner', roles: ['CUSTOMER'] } });
  h.getInvoiceById.mockResolvedValue({
    userId: 'owner',
    invoiceNumber: 'FAC-001',
    amount: 10,
    currency: 'EUR',
    status: 'paid',
    issueDate: new Date('2026-01-15'),
  });
  h.findById.mockResolvedValue({ email: 'ada@test.fr', name: 'Ada' });
  h.generateInvoicePDF.mockResolvedValue(Buffer.from('%PDF'));
  h.sendEmail.mockResolvedValue(true);
});

describe('POST /api/invoices/[id]/send-email — branches', () => {
  it('refuse une session sans identifiant et un rôle absent', async () => {
    h.auth.mockResolvedValueOnce(null);
    expect((await post()).status).toBe(401);

    h.auth.mockResolvedValueOnce({ user: {} });
    expect((await post()).status).toBe(401);

    h.auth.mockResolvedValueOnce({ user: { id: 'visitor' } });
    h.getInvoiceById.mockResolvedValueOnce({ userId: 'owner', invoiceNumber: 'FAC-001', amount: 1 });
    expect((await post()).status).toBe(403);
  });

  it('autorise un admin ou un superadmin qui n’est pas le propriétaire', async () => {
    h.getInvoiceById.mockResolvedValue({ userId: 'owner', invoiceNumber: 'FAC-001', amount: 12, status: 'paid' });
    h.auth.mockResolvedValueOnce({ user: { id: 'admin', roles: ['ADMIN'] } });
    expect((await post(ID, 'req-admin')).status).toBe(200);

    h.auth.mockResolvedValueOnce({ user: { id: 'root', roles: ['SUPERADMIN'] } });
    expect((await post()).status).toBe(200);
  });

  it('répond 404 si l’utilisateur est absent', async () => {
    h.findById.mockResolvedValueOnce(null);
    expect((await post()).status).toBe(404);
  });

  it('compose le nom, la devise, la date et le statut manquants', async () => {
    const cases: Array<{ user: User; invoice: Invoice; expected: string }> = [
      {
        user: { email: 'a.b+c@test.fr', firstName: 'Ada', lastName: 'Lovelace' },
        invoice: { status: 'pending', dueDate: new Date('2026-02-01'), currency: 'XOF', invoiceNumber: 'FAC/01' },
        expected: 'Ada Lovelace',
      },
      {
        user: { email: 'only-first@test.fr', firstName: 'Grace' },
        invoice: { status: 'draft' },
        expected: 'Grace',
      },
      {
        user: { email: 'only-last@test.fr', lastName: 'Hopper' },
        invoice: { status: 'pending' },
        expected: 'Hopper',
      },
      {
        user: { email: 'client@test.fr' },
        invoice: { status: 'sent' },
        expected: 'Client',
      },
    ];

    for (const item of cases) {
      h.findById.mockResolvedValueOnce(item.user);
      h.getInvoiceById.mockResolvedValueOnce({
        userId: 'owner',
        invoiceNumber: 'FAC-001',
        amount: 20,
        ...item.invoice,
      });
      expect((await post()).status).toBe(200);
      expect(sentHtml()).toContain(item.expected);
    }

    const tagged = h.sendEmail.mock.calls[0]?.[0] as { tags: Array<{ value: string }> };
    expect(tagged.tags[1]?.value).toBe('FAC_01');
    expect(tagged.tags[2]?.value).toContain('a_b_c_test_fr');
  });

  it('répond 500 si l’envoi échoue ou si la facture est illisible', async () => {
    h.sendEmail.mockResolvedValueOnce(false);
    expect((await post()).status).toBe(500);

    h.getInvoiceById.mockRejectedValueOnce(new Error('mongo'));
    const res = await post('inv-err');
    expect(res.status).toBe(500);
    expect(h.captureException).toHaveBeenCalled();
  });
});
