// @vitest-environment node
/**
 * lib/invoices/utils : libellés et couleurs de statut, formats, retard et priorité.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  formatCurrency,
  formatDate,
  getInvoicePriority,
  getInvoiceStatusColor,
  getInvoiceStatusText,
  isInvoiceOverdue,
} from '@/lib/invoices/utils';

const NOW = new Date('2026-12-13T12:00:00Z');
const inDays = (days: number) => new Date(NOW.getTime() + days * 86_400_000).toISOString();

describe('lib/invoices/utils', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('associe une couleur et un libellé à chaque statut', () => {
    expect(['PAID', 'PENDING', 'OVERDUE', 'CANCELLED', 'DRAFT'].map(getInvoiceStatusColor)).toEqual([
      'bg-green-100 text-green-800',
      'bg-yellow-100 text-yellow-800',
      'bg-red-100 text-red-800',
      'bg-gray-100 text-gray-800',
      'bg-gray-100 text-gray-800',
    ]);
    expect(['PAID', 'PENDING', 'OVERDUE', 'CANCELLED', 'DRAFT'].map(getInvoiceStatusText)).toEqual([
      'Payée',
      'En attente',
      'En retard',
      'Annulée',
      'DRAFT',
    ]);
  });

  it('formate montants et dates en français', () => {
    expect(formatCurrency(1234.5).replace(/\s/g, ' ')).toBe('1 234,50 €');
    expect(formatCurrency(10, 'USD').replace(/\s/g, ' ')).toBe('10,00 $US');
    expect(formatDate('2026-03-05T12:00:00Z')).toBe('05/03/2026');
    expect(formatDate(new Date('2026-12-25T12:00:00Z'))).toBe('25/12/2026');
  });

  it('détecte une facture en retard sauf si payée ou annulée', () => {
    expect(isInvoiceOverdue({ status: 'PENDING', dueDate: inDays(-1) })).toBe(true);
    expect(isInvoiceOverdue({ status: 'PENDING', dueDate: inDays(1) })).toBe(false);
    expect(isInvoiceOverdue({ status: 'PAID', dueDate: inDays(-1) })).toBe(false);
    expect(isInvoiceOverdue({ status: 'CANCELLED', dueDate: inDays(-1) })).toBe(false);
  });

  it('calcule la priorité selon l’échéance', () => {
    expect(getInvoicePriority({ status: 'PAID', dueDate: inDays(-5) })).toBe('low');
    expect(getInvoicePriority({ status: 'CANCELLED', dueDate: inDays(-5) })).toBe('low');
    expect(getInvoicePriority({ status: 'PENDING', dueDate: inDays(-5) })).toBe('high');
    expect(getInvoicePriority({ status: 'PENDING', dueDate: inDays(2) })).toBe('high');
    expect(getInvoicePriority({ status: 'PENDING', dueDate: inDays(6) })).toBe('medium');
    expect(getInvoicePriority({ status: 'PENDING', dueDate: inDays(20) })).toBe('low');
  });
});
