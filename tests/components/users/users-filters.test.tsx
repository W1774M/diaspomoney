/**
 * Filtres utilisateurs : recherche, rôle et statut.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import UsersFilters from '@/components/users/UsersFilters';
import { ROLES, USER_STATUSES } from '@/lib/constants';

describe('UsersFilters', () => {
  it('propage recherche, rôle et statut', () => {
    const setSearchTerm = vi.fn();
    const setRoleFilter = vi.fn();
    const setStatusFilter = vi.fn();
    render(
      <UsersFilters
        searchTerm=""
        setSearchTerm={setSearchTerm}
        roleFilter="ALL"
        setRoleFilter={setRoleFilter}
        statusFilter="ALL"
        setStatusFilter={setStatusFilter}
      />,
    );

    fireEvent.change(screen.getByLabelText('Rechercher'), { target: { value: 'awa' } });
    fireEvent.change(screen.getByLabelText('Rôle'), { target: { value: ROLES.PROVIDER } });
    fireEvent.change(screen.getByLabelText('Statut'), {
      target: { value: USER_STATUSES.PENDING },
    });

    expect(setSearchTerm).toHaveBeenCalledWith('awa');
    expect(setRoleFilter).toHaveBeenCalledWith(ROLES.PROVIDER);
    expect(setStatusFilter).toHaveBeenCalledWith(USER_STATUSES.PENDING);
  });

  it('affiche les valeurs contrôlées', () => {
    render(
      <UsersFilters
        searchTerm="csm"
        setSearchTerm={vi.fn()}
        roleFilter="CSM"
        setRoleFilter={vi.fn()}
        statusFilter="ACTIVE"
        setStatusFilter={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('Rechercher')).toHaveValue('csm');
    expect(screen.getByLabelText('Rôle')).toHaveValue(ROLES.CSM);
    expect(screen.getByLabelText('Statut')).toHaveValue(USER_STATUSES.ACTIVE);
  });
});
