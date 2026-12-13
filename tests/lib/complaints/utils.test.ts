// @vitest-environment node
/**
 * lib/complaints/utils : libellés, couleurs, ancienneté et urgence d'une réclamation.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  formatComplaintDate,
  getComplaintAge,
  getPriorityColor,
  getPriorityText,
  getStatusColor,
  getStatusText,
  getTypeText,
  isRecentComplaint,
  isUrgentComplaint,
  needsAttention,
} from '@/lib/complaints/utils';
import type { Complaint } from '@/lib/types';

const NOW = new Date('2026-12-13T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

function complaint(overrides: Partial<Complaint>): Complaint {
  return {
    priority: 'MEDIUM',
    status: 'OPEN',
    createdAt: NOW,
    ...overrides,
  } as Complaint;
}

describe('lib/complaints/utils', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['OPEN', 'text-red-600 bg-red-100', 'Ouverte'],
    ['IN_PROGRESS', 'text-yellow-600 bg-yellow-100', 'En cours'],
    ['RESOLVED', 'text-green-600 bg-green-100', 'Résolue'],
    ['CLOSED', 'text-gray-600 bg-gray-100', 'Fermée'],
    ['ARCHIVED', 'text-gray-600 bg-gray-100', 'ARCHIVED'],
  ])('statut %s', (status, color, text) => {
    expect(getStatusColor(status)).toBe(color);
    expect(getStatusText(status)).toBe(text);
  });

  it.each([
    ['HIGH', 'text-red-600 bg-red-100', 'Élevée'],
    ['MEDIUM', 'text-yellow-600 bg-yellow-100', 'Moyenne'],
    ['LOW', 'text-green-600 bg-green-100', 'Faible'],
    ['URGENT', 'text-gray-600 bg-gray-100', 'URGENT'],
  ])('priorité %s', (priority, color, text) => {
    expect(getPriorityColor(priority)).toBe(color);
    expect(getPriorityText(priority)).toBe(text);
  });

  it('traduit les types connus et garde les autres', () => {
    expect(getTypeText('QUALITY')).toBe('Qualité');
    expect(getTypeText('DELAY')).toBe('Retard');
    expect(getTypeText('BILLING')).toBe('Facturation');
    expect(getTypeText('COMMUNICATION')).toBe('Communication');
    expect(getTypeText('OTHER')).toBe('OTHER');
  });

  it('formate la date en français', () => {
    expect(formatComplaintDate('2026-03-05T12:00:00Z')).toBe('05/03/2026');
  });

  it('mesure l’ancienneté et repère les réclamations récentes ou à traiter', () => {
    const twoDays = complaint({ createdAt: new Date(NOW.getTime() - 2 * DAY) });
    const tenDays = complaint({ createdAt: new Date(NOW.getTime() - 10 * DAY) });

    expect(getComplaintAge(twoDays)).toBe(2);
    expect(isRecentComplaint(twoDays)).toBe(true);
    expect(isRecentComplaint(tenDays)).toBe(false);

    expect(needsAttention(twoDays)).toBe(false);
    expect(needsAttention(tenDays)).toBe(true);
    expect(needsAttention({ ...tenDays, status: 'RESOLVED' } as Complaint)).toBe(false);
  });

  it('juge urgente une réclamation ouverte de priorité haute', () => {
    expect(isUrgentComplaint(complaint({ priority: 'HIGH' } as Partial<Complaint>))).toBe(true);
    expect(isUrgentComplaint(complaint({ priority: 'HIGH', status: 'CLOSED' } as Partial<Complaint>))).toBe(false);
    expect(isUrgentComplaint(complaint({ priority: 'LOW' } as Partial<Complaint>))).toBe(false);
  });
});
