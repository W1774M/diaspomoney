/**
 * Branches restantes de l'agrégat Complaint : statut vide, ouverture incomplète, transition identique.
 */
import { describe, expect, it } from 'vitest';

import { COMPLAINT_STATUSES, Complaint } from '@/domain/crm/Complaint';

describe('Complaint — branches restantes', () => {
  it('normalise un statut vide, accolé ou inconnu', () => {
    expect(Complaint.mapPersistenceStatus('')).toBe(COMPLAINT_STATUSES.OPEN);
    expect(Complaint.mapPersistenceStatus('INPROGRESS')).toBe(COMPLAINT_STATUSES.IN_PROGRESS);
    expect(Complaint.mapPersistenceStatus('in-progress')).toBe(COMPLAINT_STATUSES.IN_PROGRESS);
    expect(Complaint.mapPersistenceStatus('nope')).toBe(COMPLAINT_STATUSES.OPEN);
  });

  it('refuse une ouverture sans client, réservation ou type', () => {
    expect(() => Complaint.open({ clientId: ' ', bookingId: 'b1', type: 'QUALITY' })).toThrow(/clientId/);
    expect(() => Complaint.open({ clientId: 'c1', bookingId: ' ', type: 'QUALITY' })).toThrow(/bookingId/);
    expect(() => Complaint.open({ clientId: 'c1', bookingId: 'b1', type: ' ' })).toThrow(/type/);
  });

  it('réhydrate un type vide et ignore une transition vers le même statut', () => {
    expect(() =>
      Complaint.rehydrate({ clientId: ' ', bookingId: 'b1', type: 'QUALITY', status: 'OPEN' }),
    ).toThrow(/clientId/);
    expect(() =>
      Complaint.rehydrate({ clientId: 'c1', bookingId: ' ', type: 'QUALITY', status: 'OPEN' }),
    ).toThrow(/bookingId/);

    const complaint = Complaint.rehydrate({
      clientId: 'c1',
      bookingId: 'b1',
      type: '',
      status: 'OPEN',
    });
    expect(complaint.currentStatus).toBe(COMPLAINT_STATUSES.OPEN);
    complaint.transitionTo(COMPLAINT_STATUSES.OPEN);
    expect(complaint.currentStatus).toBe(COMPLAINT_STATUSES.OPEN);
  });
});
