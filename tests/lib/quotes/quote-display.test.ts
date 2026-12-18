import { describe, expect, it } from 'vitest';

import {
  formatCurrency,
  formatDate,
  getQuotePriority,
  getQuoteStatusColor,
  getQuoteStatusText,
  isQuoteExpired,
} from '@/lib/quotes/utils';

describe('affichage des devis', () => {
  it('colore et nomme les statuts connus, et renvoie le statut brut sinon', () => {
    expect(getQuoteStatusColor('PENDING')).toBe('bg-yellow-100 text-yellow-800');
    expect(getQuoteStatusColor('APPROVED')).toBe('bg-green-100 text-green-800');
    expect(getQuoteStatusColor('REJECTED')).toBe('bg-red-100 text-red-800');
    expect(getQuoteStatusColor('EXPIRED')).toBe('bg-gray-100 text-gray-800');
    expect(getQuoteStatusColor('DRAFT')).toBe('bg-gray-100 text-gray-800');

    expect(getQuoteStatusText('PENDING')).toBe('En attente');
    expect(getQuoteStatusText('APPROVED')).toBe('Approuvé');
    expect(getQuoteStatusText('REJECTED')).toBe('Rejeté');
    expect(getQuoteStatusText('EXPIRED')).toBe('Expiré');
    expect(getQuoteStatusText('DRAFT')).toBe('DRAFT');
  });

  it('formate un montant en euros et une date, chaîne ou objet', () => {
    expect(formatCurrency(12.5)).toMatch(/12,50/);
    expect(formatCurrency(12.5)).toMatch(/€/);
    expect(formatDate('2026-03-15T00:00:00')).toMatch(/15\/03\/2026|15 mars 2026/);
    expect(formatDate(new Date('2026-03-15T00:00:00'))).toMatch(/15\/03\/2026|15 mars 2026/);
  });

  it('juge l’expiration et la priorité selon le statut et la date de validité', () => {
    const past = new Date(Date.now() - 86_400_000).toISOString();
    const soon = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const week = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const later = new Date(Date.now() + 30 * 86_400_000).toISOString();

    expect(isQuoteExpired({ validUntil: past })).toBe(true);
    expect(isQuoteExpired({ validUntil: later })).toBe(false);

    expect(getQuotePriority({ status: 'APPROVED', validUntil: past })).toBe('low');
    expect(getQuotePriority({ status: 'REJECTED', validUntil: later })).toBe('low');
    expect(getQuotePriority({ status: 'PENDING', validUntil: past })).toBe('high');
    expect(getQuotePriority({ status: 'PENDING', validUntil: soon })).toBe('high');
    expect(getQuotePriority({ status: 'PENDING', validUntil: week })).toBe('medium');
    expect(getQuotePriority({ status: 'PENDING', validUntil: later })).toBe('low');
  });
});
