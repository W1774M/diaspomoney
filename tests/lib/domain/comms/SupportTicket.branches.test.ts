/**
 * Branches restantes de SupportTicket : ouverture, progression, résolution, fermeture.
 */
import { describe, expect, it } from 'vitest';

import { SUPPORT_TICKET_STATUSES, SupportTicket } from '@/domain/comms/SupportTicket';

describe('SupportTicket — branches restantes', () => {
  it('ouvre un ticket et refuse client/sujet vides', () => {
    const ticket = SupportTicket.open({ clientId: '  c1  ', subject: '  Aide  ' });
    expect(ticket.clientId).toBe('c1');
    expect(ticket.subject).toBe('Aide');
    expect(ticket.currentStatus).toBe(SUPPORT_TICKET_STATUSES.OPEN);

    expect(() => SupportTicket.open({ clientId: ' ', subject: 'x' })).toThrow(/clientId/);
    expect(() => SupportTicket.open({ clientId: 'c1', subject: '  ' })).toThrow(/subject/);
  });

  it('passe OPEN → IN_PROGRESS puis refuse un second startProgress', () => {
    const ticket = SupportTicket.open({ clientId: 'c1', subject: 'Bug' });
    ticket.startProgress();
    expect(ticket.currentStatus).toBe(SUPPORT_TICKET_STATUSES.IN_PROGRESS);
    expect(() => ticket.startProgress()).toThrow(/Only OPEN/);
  });

  it('résout depuis OPEN ou IN_PROGRESS et refuse sinon', () => {
    const fromOpen = SupportTicket.open({ clientId: 'c1', subject: 'A' });
    fromOpen.resolve();
    expect(fromOpen.currentStatus).toBe(SUPPORT_TICKET_STATUSES.RESOLVED);
    expect(() => fromOpen.resolve()).toThrow(/Cannot resolve/);

    const fromProgress = SupportTicket.open({ clientId: 'c1', subject: 'B' });
    fromProgress.startProgress();
    fromProgress.resolve();
    expect(fromProgress.currentStatus).toBe(SUPPORT_TICKET_STATUSES.RESOLVED);

    const closed = SupportTicket.open({ clientId: 'c1', subject: 'C' });
    closed.close();
    expect(closed.currentStatus).toBe(SUPPORT_TICKET_STATUSES.CLOSED);
    expect(() => closed.startProgress()).toThrow(/Only OPEN/);
    expect(() => closed.resolve()).toThrow(/Cannot resolve/);
  });
});
