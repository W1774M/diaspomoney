/**
 * Branches restantes de l'agrégat Quote : kind, email, transitions.
 */
import { describe, expect, it } from 'vitest';

import { QUOTE_KINDS, QUOTE_STATUSES, Quote } from '@/domain/crm/Quote';

describe('Quote — branches restantes', () => {
  it('crée BTP/EDUCATION et normalise l’email', () => {
    const btp = Quote.create({ kind: 'btp', contactEmail: '  Awa@Example.COM  ', clientId: 'c1' });
    expect(btp.kind).toBe(QUOTE_KINDS.BTP);
    expect(btp.contactEmail).toBe('awa@example.com');
    expect(btp.clientId).toBe('c1');
    expect(btp.currentStatus).toBe(QUOTE_STATUSES.PENDING);

    const edu = Quote.create({ kind: 'EDUCATION', contactEmail: 'edu@x.fr' });
    expect(edu.kind).toBe(QUOTE_KINDS.EDUCATION);
    expect(edu.clientId).toBeUndefined();
  });

  it('refuse un kind inconnu ou un email vide', () => {
    expect(() => Quote.create({ kind: 'HEALTH', contactEmail: 'a@x.fr' })).toThrow(
      /BTP or EDUCATION/,
    );
    expect(() => Quote.create({ kind: 'BTP', contactEmail: '   ' })).toThrow(/contactEmail/);
    expect(() => Quote.create({ kind: 'BTP', contactEmail: '' })).toThrow(/contactEmail/);
  });

  it('autorise PENDING → APPROVED/REJECTED/EXPIRED et ignore la même cible', () => {
    const quote = Quote.create({ kind: 'BTP', contactEmail: 'a@x.fr' });
    quote.transitionTo(QUOTE_STATUSES.PENDING);
    expect(quote.currentStatus).toBe(QUOTE_STATUSES.PENDING);

    quote.transitionTo(QUOTE_STATUSES.APPROVED);
    expect(quote.currentStatus).toBe(QUOTE_STATUSES.APPROVED);
    expect(() => quote.transitionTo(QUOTE_STATUSES.REJECTED)).toThrow(/Invalid quote status/);

    const rejected = Quote.create({ kind: 'BTP', contactEmail: 'b@x.fr' });
    rejected.transitionTo(QUOTE_STATUSES.REJECTED);
    expect(rejected.currentStatus).toBe(QUOTE_STATUSES.REJECTED);

    const expired = Quote.create({ kind: 'EDUCATION', contactEmail: 'c@x.fr' });
    expired.transitionTo(QUOTE_STATUSES.EXPIRED);
    expect(expired.currentStatus).toBe(QUOTE_STATUSES.EXPIRED);
    expect(() => expired.transitionTo(QUOTE_STATUSES.PENDING)).toThrow(/Invalid quote status/);
  });
});
