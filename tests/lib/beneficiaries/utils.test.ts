// @vitest-environment node
/**
 * lib/beneficiaries/utils : nom affiché, initiales, compte, contacts et ancienneté.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  formatBeneficiaryName,
  formatCreationDate,
  getAccountStatus,
  getAccountStatusColor,
  getAccountStatusDisplay,
  getBeneficiaryInitials,
  getContactMethods,
  hasContactInfo,
  isRecentlyAdded,
} from '@/lib/beneficiaries/utils';
import type { Beneficiary } from '@/lib/types';

const NOW = new Date('2026-12-13T12:00:00Z');
const b = (overrides: Partial<Beneficiary>) =>
  ({ relationship: 'PARENT', createdAt: NOW, ...overrides }) as Beneficiary;

describe('lib/beneficiaries/utils', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('compose le nom affiché avec repli sur prénom, e-mail puis inconnu', () => {
    expect(formatBeneficiaryName(b({ name: 'Mama Awa' }))).toBe('Mama Awa (PARENT)');
    expect(formatBeneficiaryName(b({ firstName: 'Awa', lastName: 'Diallo' }))).toBe('Awa Diallo (PARENT)');
    expect(formatBeneficiaryName(b({ lastName: 'Diallo' }))).toBe('Diallo (PARENT)');
    expect(formatBeneficiaryName(b({ email: 'awa@d.fr' }))).toBe('awa@d.fr (PARENT)');
    expect(formatBeneficiaryName(b({}))).toBe('Unknown (PARENT)');
  });

  it('calcule les initiales', () => {
    expect(getBeneficiaryInitials(b({ name: 'awa  diallo sow' }))).toBe('AD');
    expect(getBeneficiaryInitials(b({ firstName: 'Bill' }))).toBe('B');
    expect(getBeneficiaryInitials(b({ email: 'x@d.fr' }))).toBe('X');
    expect(getBeneficiaryInitials(b({}))).toBe('U');
  });

  it('décrit le compte du bénéficiaire', () => {
    const withAccount = b({ hasAccount: true });
    const without = b({ hasAccount: false });
    expect([getAccountStatus(withAccount), getAccountStatus(without)]).toEqual(['with', 'without']);
    expect(getAccountStatusDisplay(withAccount)).toBe('Compte actif');
    expect(getAccountStatusDisplay(without)).toBe('Sans compte');
    expect(getAccountStatusColor(withAccount)).toBe('bg-green-100 text-green-800');
    expect(getAccountStatusColor(without)).toBe('bg-orange-100 text-orange-800');
  });

  it('liste les moyens de contact', () => {
    expect(getContactMethods(b({ email: 'a@d.fr', phone: '+221' }))).toEqual(['email', 'phone']);
    expect(getContactMethods(b({ phone: '+221' }))).toEqual(['phone']);
    expect(getContactMethods(b({}))).toEqual([]);
    expect(hasContactInfo(b({ phone: '+221' }))).toBe(true);
    expect(hasContactInfo(b({}))).toBe(false);
  });

  it('formate la date et repère un ajout récent', () => {
    expect(formatCreationDate(b({ createdAt: new Date('2026-03-05T12:00:00Z') }))).toBe('05/03/2026');
    expect(isRecentlyAdded(b({ createdAt: new Date('2026-12-10T12:00:00Z') }))).toBe(true);
    expect(isRecentlyAdded(b({ createdAt: new Date('2026-11-01T12:00:00Z') }))).toBe(false);
  });
});
