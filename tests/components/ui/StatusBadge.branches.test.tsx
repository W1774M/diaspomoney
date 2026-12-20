/**
 * Branches de StatusBadge : statuts, tailles, icône.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { StatusBadge } from '@/components/ui/StatusBadge';

describe('StatusBadge — branches', () => {
  it.each([
    ['ACTIVE', 'Actif'],
    ['active', 'Actif'],
    ['INACTIVE', 'Inactif'],
    ['PENDING', 'En attente'],
    ['SUSPENDED', 'Suspendu'],
    ['CUSTOM', 'CUSTOM'],
  ] as const)('affiche le libellé pour %s', (status, label) => {
    render(<StatusBadge status={status} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('applique sm/md/lg et masque l’icône', () => {
    const { rerender, container } = render(<StatusBadge status="ACTIVE" size="sm" />);
    expect(container.querySelector('.w-1\\.5')).toBeTruthy();

    rerender(<StatusBadge status="ACTIVE" size="md" />);
    expect(container.querySelector('.w-2')).toBeTruthy();

    rerender(<StatusBadge status="ACTIVE" size="lg" />);
    expect(container.querySelector('.w-2\\.5')).toBeTruthy();

    rerender(<StatusBadge status="ACTIVE" showIcon={false} />);
    expect(container.querySelector('.rounded-full.mr-2')).toBeNull();
    expect(screen.getByText('Actif')).toBeInTheDocument();
  });
});
