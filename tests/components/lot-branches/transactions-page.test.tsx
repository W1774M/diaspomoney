/**
 * Historique des transactions : états, statuts et filtres.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TransactionStatus } from '@/lib/types';

const tx = vi.hoisted(() => ({
  list: [] as Array<Record<string, unknown>>,
  loading: false,
  error: null as string | null,
  refetch: vi.fn(),
  user: null as { id?: string } | null,
  userId: undefined as string | undefined,
}));

vi.mock('@/hooks', () => ({
  useAuth: () => ({ user: tx.user }),
}));
vi.mock('@/hooks/transactions', async () => {
  const actual = await vi.importActual<typeof import('@/hooks/transactions')>('@/hooks/transactions');
  return {
    useTransactions: (opts: { userId?: string }) => {
      tx.userId = opts.userId;
      return {
        transactions: tx.list,
        loading: tx.loading,
        error: tx.error,
        refetch: tx.refetch,
      };
    },
    useTransactionFilters: actual.useTransactionFilters,
  };
});

import TransactionsPage from '@/components/transactions/TransactionsPage';

function transaction(partial: Record<string, unknown>) {
  return {
    _id: 'tx1',
    amount: 10,
    currency: 'EUR',
    status: TransactionStatus.COMPLETED,
    type: 'PAYMENT',
    createdAt: new Date(2026, 2, 15),
    description: 'Consultation',
    ...partial,
  };
}

describe('Page des transactions', () => {
  beforeEach(() => {
    tx.list = [];
    tx.loading = false;
    tx.error = null;
    tx.user = null;
    tx.refetch.mockReset();
  });

  it('affiche le chargement, l’erreur et la liste vide', () => {
    tx.loading = true;
    tx.user = { id: 'user-1' };
    const view = render(<TransactionsPage />);
    expect(document.querySelector('.animate-spin')).toBeTruthy();

    tx.loading = false;
    tx.error = 'Service indisponible';
    tx.user = {};
    view.rerender(<TransactionsPage />);
    expect(screen.getByText('Service indisponible')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(tx.refetch).toHaveBeenCalled();

    tx.error = null;
    view.rerender(<TransactionsPage />);
    expect(screen.getByRole('heading', { name: 'Aucune transaction' })).toBeInTheDocument();
    expect(screen.getByText('0.00 €')).toBeInTheDocument();
  });

  it('détaille chaque statut puis filtre la liste', () => {
    tx.user = { id: 'user-1' };
    tx.list = [
      transaction({ _id: 'c1', status: TransactionStatus.COMPLETED, amount: 10 }),
      transaction({ _id: 'c2', status: 'completed', amount: 1, type: undefined, description: undefined, metadata: { description: 'Via métadonnées' } }),
      transaction({ _id: 'p1', status: TransactionStatus.PENDING, amount: 2 }),
      transaction({ _id: 'p2', status: 'pending', amount: 3, description: 'Attente' }),
      transaction({ _id: 'f1', status: TransactionStatus.FAILED, amount: 4 }),
      transaction({ _id: 'f2', status: 'failed', amount: 5 }),
      transaction({ _id: 'r1', status: TransactionStatus.REFUNDED, amount: 6 }),
      transaction({ _id: 'r2', status: 'refunded', amount: 7 }),
      transaction({ _id: 'x1', status: TransactionStatus.PROCESSING, amount: 8, description: undefined, metadata: undefined }),
    ];
    render(<TransactionsPage />);

    expect(screen.getAllByText('Complétée').length).toBeGreaterThan(1);
    expect(screen.getAllByText('En attente').length).toBeGreaterThan(1);
    expect(screen.getAllByText('Échouée').length).toBeGreaterThan(1);
    expect(screen.getAllByText('Remboursée').length).toBeGreaterThan(1);
    expect(screen.getByText('PROCESSING')).toBeInTheDocument();
    expect(screen.getByText('Via métadonnées')).toBeInTheDocument();
    expect(screen.getAllByText('Paiement').length).toBeGreaterThan(0);
    expect(screen.getAllByText('payment').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Card').length).toBeGreaterThan(0);
    expect(screen.getByText('10.00 EUR')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Rechercher une transaction...'), { target: { value: 'attente' } });
    expect(screen.getByText('Attente')).toBeInTheDocument();
    expect(screen.queryByText('Via métadonnées')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Effacer les filtres' })).toBeInTheDocument();

    fireEvent.change(screen.getByTitle('Filtrer par statut'), { target: { value: TransactionStatus.REFUNDED } });
    expect(screen.queryByText('Attente')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    expect(screen.getByText('Via métadonnées')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Effacer les filtres' })).not.toBeInTheDocument();
  });
});
