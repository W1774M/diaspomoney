/**
 * Statistiques du tableau de bord : admin, CSM et client.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import DashboardStats from '@/components/dashboard/DashboardStats';

const stats = { bookings: 4, invoices: 2 };

describe('DashboardStats', () => {
  it('ajoute les utilisateurs pour un admin et retombe à zéro sans valeur', () => {
    const { rerender } = render(<DashboardStats stats={{ ...stats, users: 8 }} isAdmin isCSM={false} />);
    expect(screen.getByText('Utilisateurs')).toBeInTheDocument();
    expect(screen.getByText('8')).toBeInTheDocument();
    expect(screen.getByText('Tous les rendez-vous')).toBeInTheDocument();
    expect(screen.getByText('Toutes les factures')).toBeInTheDocument();

    rerender(<DashboardStats stats={stats} isAdmin isCSM={false} />);
    expect(screen.getByText('0')).toBeInTheDocument();
  });

  it('traite un CSM comme un admin et un client avec ses propres libellés', () => {
    const { rerender } = render(<DashboardStats stats={{ ...stats, users: 0 }} isAdmin={false} isCSM />);
    expect(screen.getByText('Utilisateurs')).toBeInTheDocument();
    expect(screen.getByText('Tous les rendez-vous')).toBeInTheDocument();

    rerender(<DashboardStats stats={stats} isAdmin={false} isCSM={false} />);
    expect(screen.queryByText('Utilisateurs')).not.toBeInTheDocument();
    expect(screen.getByText('Mes rendez-vous')).toBeInTheDocument();
    expect(screen.getByText('Mes factures')).toBeInTheDocument();
  });
});
