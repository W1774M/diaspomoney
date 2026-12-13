// @vitest-environment node
/**
 * Règles du domaine facture : réhydratation, transitions de statut, totaux et validations.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Invoice } from '@/domain/billing/Invoice';
import { InvoiceLine } from '@/domain/billing/InvoiceLine';
import { canTransitionInvoiceStatus } from '@/domain/billing/InvoiceStatus';

const NOW = new Date('2026-12-13T12:00:00.000Z');
const DUE = new Date('2026-12-31T00:00:00.000Z');

const draft = () =>
  Invoice.draft({
    clientId: ' client-1 ',
    currency: 'xof',
    items: [
      { description: ' Consultation ', quantity: 2, unitPrice: 10.005 },
      { description: 'Frais', quantity: 1, unitPrice: 5 },
    ],
    tax: 2.5,
    dueDate: DUE,
    notes: 'Merci',
  });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Invoice', () => {
  it('crée un brouillon avec totaux et charge utile', () => {
    const invoice = draft();
    expect(invoice.status).toBe('DRAFT');
    expect(invoice.subtotal.amount).toBe(25.01);
    expect(invoice.totalAmount.amount).toBe(27.51);
    expect(invoice.toCreatePayload()).toEqual({
      userId: 'client-1',
      amount: 25.01,
      currency: 'XOF',
      tax: 2.5,
      totalAmount: 27.51,
      status: 'DRAFT',
      dueDate: DUE,
      items: [
        { description: 'Consultation', quantity: 2, unitPrice: 10.005, total: 20.01 },
        { description: 'Frais', quantity: 1, unitPrice: 5, total: 5 },
      ],
      notes: 'Merci',
    });
  });

  it('applique les valeurs par défaut du brouillon', () => {
    const invoice = Invoice.draft({ clientId: 'c', items: [{ description: 'A', quantity: 1, unitPrice: 1 }] });
    const payload = invoice.toCreatePayload();
    expect(payload.currency).toBe('EUR');
    expect(payload.tax).toBe(0);
    expect(payload.dueDate).toEqual(new Date('2027-01-12T12:00:00.000Z'));
    expect(payload).not.toHaveProperty('notes');
    expect(Invoice.defaultDueDate(1)).toEqual(new Date('2026-12-14T12:00:00.000Z'));
  });

  it('refuse un brouillon invalide', () => {
    const item = { description: 'A', quantity: 1, unitPrice: 1 };
    expect(() => Invoice.draft({ clientId: '  ', items: [item] })).toThrow('clientId is required');
    expect(() => Invoice.draft({ clientId: 'c', items: [] })).toThrow('at least one line');
    expect(() => Invoice.draft({ clientId: 'c', items: [item], tax: -1 })).toThrow('tax must be >= 0');
  });

  it('valide les lignes', () => {
    expect(() => InvoiceLine.of({ description: ' ', quantity: 1, unitPrice: 1 })).toThrow('description is required');
    expect(() => InvoiceLine.of({ description: 'A', quantity: 0, unitPrice: 1 })).toThrow('quantity must be >= 1');
    expect(() => InvoiceLine.of({ description: 'A', quantity: Number.NaN, unitPrice: 1 })).toThrow('quantity');
    expect(() => InvoiceLine.of({ description: 'A', quantity: 1, unitPrice: -1 })).toThrow('unitPrice must be >= 0');
  });

  it('traduit les statuts de persistance', () => {
    expect(Invoice.mapPersistenceStatus('pending')).toBe('SENT');
    expect(Invoice.mapPersistenceStatus('paid')).toBe('PAID');
    expect(Invoice.mapPersistenceStatus('archivée')).toBe('DRAFT');
    expect(Invoice.mapPersistenceStatus(undefined as never)).toBe('DRAFT');
  });

  it('réhydrate une facture stockée, avec ou sans lignes', () => {
    const stored = Invoice.rehydrate({
      clientId: 'c',
      currency: 'eur',
      items: [{ description: 'A', quantity: 1, unitPrice: 30 }],
      tax: 3,
      status: 'PENDING',
      dueDate: DUE,
      notes: 'n',
    });
    expect(stored.status).toBe('SENT');
    expect(stored.toPersistenceStatus()).toBe('PENDING');
    expect(stored.toCreatePayload()).toMatchObject({ amount: 30, totalAmount: 33, notes: 'n' });

    const empty = Invoice.rehydrate({ clientId: 'c', status: 'DRAFT', dueDate: DUE });
    expect(empty.toCreatePayload()).toMatchObject({
      currency: 'EUR',
      tax: 0,
      items: [{ description: 'Line', quantity: 1, unitPrice: 0, total: 0 }],
    });
    expect(empty.toPersistenceStatus()).toBe('DRAFT');
  });

  it('applique les statuts cibles', () => {
    const sent = draft();
    sent.applyTargetStatus('DRAFT');
    expect(sent.status).toBe('DRAFT');
    sent.applyTargetStatus('PENDING');
    expect(sent.status).toBe('SENT');

    const paidAt = new Date('2026-12-14T00:00:00.000Z');
    sent.applyTargetStatus('PAID', paidAt);
    expect(sent.status).toBe('PAID');
    expect(() => sent.cancel()).toThrow('Cannot cancel a PAID invoice');
    expect(() => sent.applyTargetStatus('SENT')).toThrow('Invalid invoice status transition: PAID → SENT');

    const cancelled = draft();
    cancelled.applyTargetStatus('CANCELLED');
    expect(cancelled.status).toBe('CANCELLED');

    const overdue = draft();
    overdue.send();
    overdue.applyTargetStatus('OVERDUE');
    expect(overdue.status).toBe('OVERDUE');
    overdue.markPaid();
    expect(overdue.status).toBe('PAID');

    expect(() => draft().applyTargetStatus('OVERDUE')).toThrow('DRAFT → OVERDUE');
  });

  it('passe en retard seulement après échéance d’une facture envoyée', () => {
    const invoice = draft();
    invoice.markOverdueIfNeeded(new Date('2027-02-01'));
    expect(invoice.status).toBe('DRAFT');

    invoice.send();
    invoice.markOverdueIfNeeded();
    expect(invoice.status).toBe('SENT');
    invoice.markOverdueIfNeeded(new Date('2027-02-01'));
    expect(invoice.status).toBe('OVERDUE');
    invoice.markOverdueIfNeeded(new Date('2027-03-01'));
    expect(invoice.status).toBe('OVERDUE');
  });

  it('autorise seulement les transitions prévues', () => {
    expect(canTransitionInvoiceStatus('SENT', 'SENT')).toBe(true);
    expect(canTransitionInvoiceStatus('OVERDUE', 'PAID')).toBe(true);
    expect(canTransitionInvoiceStatus('CANCELLED', 'PAID')).toBe(false);
    expect(canTransitionInvoiceStatus('INCONNU' as never, 'PAID')).toBe(false);
  });
});
