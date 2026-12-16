/**
 * Page des devis : filtres, erreur et actions transmises au tableau.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  push: vi.fn(),
  refetch: vi.fn(),
  updateFilter: vi.fn(),
  clearFilters: vi.fn(),
  deleteQuote: vi.fn(),
  approveQuote: vi.fn(),
  rejectQuote: vi.fn(),
  downloadQuote: vi.fn(),
  isAdmin: vi.fn(() => false),
  useQuotes: vi.fn(),
  userId: 'u1' as string | undefined,
  error: 'Devis indisponibles' as string | null,
  filters: true,
}));

vi.mock('@/hooks', () => ({
  useAuth: () => ({
    user: h.userId ? { id: h.userId } : undefined,
    isAdmin: h.isAdmin,
  }),
}));
vi.mock('@/hooks/usePermissions', () => ({
  usePermissions: () => ({ canCreateQuotes: true }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: h.push }),
}));
vi.mock('@/hooks/quotes', () => ({
  useQuotes: (args: unknown) => {
    h.useQuotes(args);
    return { quotes: [], loading: false, error: h.error, refetch: h.refetch };
  },
  useQuoteFilters: () => ({
    filteredQuotes: [{ id: 'q1' }],
    updateFilter: h.updateFilter,
    clearFilters: h.clearFilters,
    hasActiveFilters: h.filters,
  }),
  useQuoteActions: () => ({
    deleteQuote: h.deleteQuote,
    approveQuote: h.approveQuote,
    rejectQuote: h.rejectQuote,
    downloadQuote: h.downloadQuote,
  }),
}));
vi.mock('@/components/quotes/QuotesHeader', () => ({
  default: ({ onAddQuote }: { onAddQuote: () => void }) => (
    <button type="button" onClick={onAddQuote}>
      Nouveau devis
    </button>
  ),
}));
vi.mock('@/components/quotes/QuotesFilters', () => ({
  default: ({
    setSearchTerm,
    setStatusFilter,
    setDateFilter,
  }: {
    setSearchTerm: (value: string) => void;
    setStatusFilter: (value: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'ALL') => void;
    setDateFilter: (value: string) => void;
  }) => (
    <div>
      <button type="button" onClick={() => setSearchTerm('awa')}>
        Chercher
      </button>
      <button type="button" onClick={() => setStatusFilter('PENDING')}>
        Statut
      </button>
      <button type="button" onClick={() => setDateFilter('2026-01-01')}>
        Date
      </button>
    </div>
  ),
}));
vi.mock('@/components/quotes/QuotesTable', () => ({
  default: ({
    onView,
    onEdit,
    onDelete,
    onDownload,
    onApprove,
    onReject,
  }: {
    onView: (id: string) => void;
    onEdit: (id: string) => void;
    onDelete: (id: string) => void;
    onDownload: (id: string) => void;
    onApprove: (id: string) => void;
    onReject: (id: string) => void;
  }) => (
    <div>
      <button type="button" onClick={() => onView('q1')}>Voir</button>
      <button type="button" onClick={() => onEdit('q1')}>Modifier</button>
      <button type="button" onClick={() => onDelete('q1')}>Supprimer</button>
      <button type="button" onClick={() => onDownload('q1')}>Télécharger</button>
      <button type="button" onClick={() => onApprove('q1')}>Approuver</button>
      <button type="button" onClick={() => onReject('q1')}>Refuser</button>
    </div>
  ),
}));

import QuotesPage from '@/components/quotes/QuotesPage';

describe('QuotesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.userId = 'u1';
    h.error = 'Devis indisponibles';
    h.filters = true;
    h.isAdmin.mockReturnValue(true);
  });

  it('propage les filtres, l’erreur et les actions', () => {
    render(<QuotesPage />);
    expect(screen.getByText('Devis indisponibles')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(h.refetch).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Effacer tous les filtres' }));
    expect(h.clearFilters).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Nouveau devis' }));
    expect(h.push).toHaveBeenCalledWith('/dashboard/quotes/new');
    fireEvent.click(screen.getByRole('button', { name: 'Chercher' }));
    fireEvent.click(screen.getByRole('button', { name: 'Statut' }));
    fireEvent.click(screen.getByRole('button', { name: 'Date' }));
    expect(h.updateFilter).toHaveBeenCalledWith('searchTerm', 'awa');
    expect(h.updateFilter).toHaveBeenCalledWith('statusFilter', 'PENDING');
    expect(h.updateFilter).toHaveBeenCalledWith('dateFilter', '2026-01-01');
    expect(h.useQuotes).toHaveBeenCalledWith(expect.objectContaining({ status: 'PENDING', userId: 'u1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Voir' }));
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }));
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger' }));
    fireEvent.click(screen.getByRole('button', { name: 'Approuver' }));
    fireEvent.click(screen.getByRole('button', { name: 'Refuser' }));
    expect(h.push).toHaveBeenCalledWith('/dashboard/quotes/q1');
    expect(h.push).toHaveBeenCalledWith('/dashboard/quotes/q1/edit');
    expect(h.deleteQuote).toHaveBeenCalledWith('q1');
    expect(h.downloadQuote).toHaveBeenCalledWith('q1');
    expect(h.approveQuote).toHaveBeenCalledWith('q1');
    expect(h.rejectQuote).toHaveBeenCalledWith('q1');
  });

  it('demande tous les statuts quand le compte n’est pas connecté', () => {
    h.userId = undefined;
    h.error = null;
    h.filters = false;
    h.isAdmin.mockReturnValue(false);
    render(<QuotesPage />);
    expect(screen.queryByText('Réessayer')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Effacer tous les filtres' })).not.toBeInTheDocument();
    expect(h.useQuotes).toHaveBeenCalledWith(
      expect.objectContaining({ userId: undefined, isAdmin: false }),
    );
    const first = h.useQuotes.mock.calls[0]?.[0] as { status?: string };
    expect(first.status).toBeUndefined();
  });
});
