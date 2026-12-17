/**
 * Cartes utilisateurs : variation positive, négative, nulle et valeurs par défaut.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import UsersStatsCards from '@/components/users/UsersStatsCards';

describe('UsersStatsCards', () => {
  it('affiche zéro sans historique et les défauts du jour', () => {
    render(<UsersStatsCards totalUsers={0} />);
    expect(screen.getByText('0% from last month')).toBeInTheDocument();
    expect(screen.getAllByText('0').length).toBeGreaterThanOrEqual(1);
  });

  it('affiche une hausse puis une baisse', () => {
    const { rerender } = render(<UsersStatsCards totalUsers={150} usersToday={3} previousMonthUsers={100} />);
    expect(screen.getByText('+50% from last month')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();

    rerender(<UsersStatsCards totalUsers={50} usersToday={1} previousMonthUsers={100} />);
    expect(screen.getByText('-50% from last month')).toBeInTheDocument();
  });

  it('reste à zéro quand le mois précédent est explicitement nul', () => {
    render(<UsersStatsCards totalUsers={12} previousMonthUsers={0} usersToday={0} />);
    expect(screen.getByText('0% from last month')).toBeInTheDocument();
  });
});
