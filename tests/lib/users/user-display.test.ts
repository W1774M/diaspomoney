import { describe, expect, it } from 'vitest';

import { UserRole, UserStatus } from '@/lib/types';
import {
  formatUserName,
  getRoleColor,
  getRoleText,
  getStatusColor,
  getStatusText,
  getUserInitials,
} from '@/lib/users/utils';

describe('affichage utilisateur', () => {
  it('donne une couleur et un libellé à chaque rôle, y compris un rôle inconnu', () => {
    expect(getRoleColor(UserRole.ADMIN)).toBe('bg-red-100 text-red-800');
    expect(getRoleColor(UserRole.PROVIDER)).toBe('bg-blue-100 text-blue-800');
    expect(getRoleColor(UserRole.CUSTOMER)).toBe('bg-green-100 text-green-800');
    expect(getRoleColor(UserRole.CSM)).toBe('bg-purple-100 text-purple-800');
    expect(getRoleColor(UserRole.BENEFICIARY)).toBe('bg-gray-100 text-gray-800');

    expect(getRoleText(UserRole.ADMIN)).toBe('Administrateur');
    expect(getRoleText(UserRole.PROVIDER)).toBe('Prestataire');
    expect(getRoleText(UserRole.CUSTOMER)).toBe('Client');
    expect(getRoleText(UserRole.CSM)).toBe('CSM');
    expect(getRoleText(UserRole.BENEFICIARY)).toBe(UserRole.BENEFICIARY);
  });

  it('donne une couleur et un libellé à chaque statut', () => {
    expect(getStatusColor(UserStatus.ACTIVE)).toBe('bg-green-100 text-green-800');
    expect(getStatusColor(UserStatus.INACTIVE)).toBe('bg-gray-100 text-gray-800');
    expect(getStatusColor(UserStatus.PENDING)).toBe('bg-yellow-100 text-yellow-800');
    expect(getStatusColor(UserStatus.SUSPENDED)).toBe('bg-red-100 text-red-800');

    expect(getStatusText(UserStatus.ACTIVE)).toBe('Actif');
    expect(getStatusText(UserStatus.INACTIVE)).toBe('Inactif');
    expect(getStatusText(UserStatus.PENDING)).toBe('En attente');
    expect(getStatusText(UserStatus.SUSPENDED)).toBe('Suspendu');
  });

  it('affiche le nom, sinon l’email, sinon un libellé, et l’initiale', () => {
    expect(formatUserName({ name: 'Awa Diallo', email: 'awa@test.fr' })).toBe('Awa Diallo');
    expect(formatUserName({ email: 'awa@test.fr' })).toBe('awa@test.fr');
    expect(formatUserName({})).toBe('Utilisateur sans nom');

    expect(getUserInitials({ name: 'awa' })).toBe('A');
    expect(getUserInitials({ email: 'moussa@test.fr' })).toBe('M');
    expect(getUserInitials({})).toBe('U');
  });
});
