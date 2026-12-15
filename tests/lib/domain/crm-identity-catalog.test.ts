// @vitest-environment node
/**
 * Petits agrégats du domaine : bénéficiaire, ensemble de rôles et spécialité.
 */
import { describe, expect, it } from 'vitest';

import { Speciality } from '@/domain/catalog/Speciality';
import { Beneficiary } from '@/domain/crm/Beneficiary';
import { DOMAIN_ROLES, RoleSet } from '@/domain/identity/RoleSet';

describe('Beneficiary', () => {
  it('crée un bénéficiaire actif, nettoie les noms et vérifie son propriétaire', () => {
    const beneficiary = Beneficiary.create({ ownerClientId: ' c1 ', firstName: ' Awa ', lastName: ' Diallo ', phone: '+221' });
    expect(beneficiary.ownerClientId).toBe('c1');
    expect(beneficiary.fullName).toBe('Awa Diallo');
    expect(beneficiary.isActive).toBe(true);
    expect(beneficiary.toBookingSnapshot()).toEqual({ firstName: 'Awa', lastName: 'Diallo', phone: '+221' });
    expect(() => beneficiary.assertOwnedBy('c1')).not.toThrow();
    expect(() => beneficiary.assertOwnedBy('c2')).toThrow('Beneficiary does not belong to this Client');

    beneficiary.deactivate();
    expect(beneficiary.isActive).toBe(false);
    beneficiary.activate();
    expect(beneficiary.isActive).toBe(true);
  });

  it('met un téléphone vide dans l’instantané si absent', () => {
    const beneficiary = Beneficiary.create({ ownerClientId: 'c1', firstName: 'Bill', lastName: 'Malar', email: 'b@d.fr' });
    expect(beneficiary.toBookingSnapshot().phone).toBe('');
  });

  it('refuse un bénéficiaire sans propriétaire ou sans nom', () => {
    expect(() => Beneficiary.create({ ownerClientId: ' ', firstName: 'A', lastName: 'B' })).toThrow('requires ownerClientId');
    expect(() => Beneficiary.create({ ownerClientId: 'c1', firstName: ' ', lastName: 'B' })).toThrow('firstName and lastName are required');
    expect(() => Beneficiary.create({ ownerClientId: 'c1', firstName: 'A', lastName: '' })).toThrow('firstName and lastName are required');
  });
});

describe('RoleSet', () => {
  it('construit un ensemble valide et donne son rôle principal', () => {
    const roles = RoleSet.of([DOMAIN_ROLES.PROVIDER, DOMAIN_ROLES.CSM]);
    expect(roles.has('PROVIDER')).toBe(true);
    expect(roles.has('ADMIN')).toBe(false);
    expect(roles.toArray()).toEqual(['PROVIDER', 'CSM']);
    expect(roles.primary()).toBe('PROVIDER');
    expect(RoleSet.defaultClient().toArray()).toEqual(['CUSTOMER']);
  });

  it('refuse un ensemble vide ou un rôle inconnu', () => {
    expect(() => RoleSet.of([])).toThrow('at least one role');
    expect(() => RoleSet.of(['CLIENT'])).toThrow('Invalid role: CLIENT');
  });
});

describe('Speciality', () => {
  it('crée une spécialité active par défaut avec une catégorie normalisée', () => {
    expect(Speciality.create({ name: ' Cardiologie ', category: 'health' })).toEqual({
      name: 'Cardiologie',
      category: 'HEALTH',
      isActive: true,
    });
    expect(Speciality.create({ name: 'Maçonnerie', category: 'BTP', isActive: false }).isActive).toBe(false);
  });

  it('refuse un nom vide ou une catégorie inconnue', () => {
    expect(() => Speciality.create({ name: ' ', category: 'HEALTH' })).toThrow('Speciality name is required');
    expect(() => Speciality.create({ name: 'Droit', category: 'LEGAL' })).toThrow('Invalid catalog category: LEGAL');
  });
});
