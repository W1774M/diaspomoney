/**
 * Page des factures : onglets, filtres et actions selon le rôle.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  push: vi.fn(),
  refetch: vi.fn(),
  updateFilter: vi.fn(),
  clearFilters: vi.fn(),
  deleteInvoice: vi.fn(),
  downloadInvoice: vi.fn(),
  isAdmin: vi.fn(() => true),
  isProvider: vi.fn(() => false),
  isCustomer: vi.fn(() => true),
  useInvoices: vi.fn(),
  userId: 'u1' as string | undefined,
  error: 'Factures indisponibles' as string | null,
  filters: true,
}));

vi.mock('@/hooks', () => ({
  useAuth: () => ({
    user: h.userId ? { id: h.userId } : undefined,
    isAdmin: h.isAdmin,
    isProvider: h.isProvider,
    isCustomer: h.isCustomer,
  }),
}));
vi.mock('@/hooks/usePermissions', () => ({
  usePermissions: () => ({ canCreateInvoices: false }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: h.push }),
}));
vi.mock('@/hooks/invoices', () => ({
  useInvoices: (args: unknown) => {
    h.useInvoices(args);
    return { invoices: [], loading: true, error: h.error, refetch: h.refetch };
  },
  useInvoiceFilters: () => ({
    filteredInvoices: [{ id: 'f1' }],
    updateFilter: h.updateFilter,
    clearFilters: h.clearFilters,
    hasActiveFilters: h.filters,
  }),
  useInvoiceActions: () => ({
    deleteInvoice: h.deleteInvoice,
    downloadInvoice: h.downloadInvoice,
  }),
}));
vi.mock('@/components/invoices/InvoicesHeader', () => ({
  default: ({ onAddInvoice }: { onAddInvoice: () => void }) => (
    <button type="button" onClick={onAddInvoice}>
      Nouvelle facture
    </button>
  ),
}));
vi.mock('@/components/invoices/InvoicesTabs', () => ({
  default: ({
    setActiveTab,
  }: {
    setActiveTab: (tab: 'all' | 'as-provider' | 'as-customer') => void;
  }) => (
    <button type="button" onClick={() => setActiveTab('as-provider')}>
      Onglet prestataire
    </button>
  ),
}));
vi.mock('@/components/invoices/InvoicesFilters', () => ({
  default: ({
    setSearchTerm,
    setStatusFilter,
    setDateFilter,
  }: {
    setSearchTerm: (value: string) => void;
    setStatusFilter: (value: 'PAID' | 'PENDING' | 'OVERDUE' | 'CANCELLED' | 'ALL') => void;
    setDateFilter: (value: string) => void;
  }) => (
    <div>
      <button type="button" onClick={() => setSearchTerm('awa')}>Chercher</button>
      <button type="button" onClick={() => setStatusFilter('OVERDUE')}>Statut</button>
      <button type="button" onClick={() => setDateFilter('2026-02-01')}>Date</button>
    </div>
  ),
}));
vi.mock('@/components/invoices/InvoicesTable', () => ({
  default: ({
    onView,
    onEdit,
    onDelete,
    onDownload,
  }: {
    onView: (id: string) => void;
    onEdit?: (id: string) => void;
    onDelete?: (id: string) => void;
    onDownload: (id: string) => void;
  }) => (
    <div>
      <button type="button" onClick={() => onView('f1')}>Voir</button>
      {onEdit ? <button type="button" onClick={() => onEdit('f1')}>Modifier</button> : null}
      {onDelete ? <button type="button" onClick={() => onDelete('f1')}>Supprimer</button> : null}
      <button type="button" onClick={() => onDownload('f1')}>Télécharger</button>
    </div>
  ),
}));

import InvoicesPage from '@/components/invoices/InvoicesPage';

describe('InvoicesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.userId = 'u1';
    h.error = 'Factures indisponibles';
    h.filters = true;
    h.isAdmin.mockReturnValue(true);
    h.isProvider.mockReturnValue(true);
    h.isCustomer.mockReturnValue(false);
  });

  it('propage les filtres et les actions d’admin', () => {
    render(<InvoicesPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Effacer tous les filtres' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle facture' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chercher' }));
    fireEvent.click(screen.getByRole('button', { name: 'Statut' }));
    fireEvent.click(screen.getByRole('button', { name: 'Date' }));
    fireEvent.click(screen.getByRole('button', { name: 'Onglet prestataire' }));
    fireEvent.click(screen.getByRole('button', { name: 'Voir' }));
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }));
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger' }));
    expect(h.refetch).toHaveBeenCalled();
    expect(h.clearFilters).toHaveBeenCalled();
    expect(h.push).toHaveBeenCalledWith('/dashboard/invoices/new');
    expect(h.push).toHaveBeenCalledWith('/dashboard/invoices/f1');
    expect(h.push).toHaveBeenCalledWith('/dashboard/invoices/f1/edit');
    expect(h.deleteInvoice).toHaveBeenCalledWith('f1');
    expect(h.downloadInvoice).toHaveBeenCalledWith('f1');
    expect(h.updateFilter).toHaveBeenCalledWith('statusFilter', 'OVERDUE');
    expect(h.useInvoices).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'OVERDUE', isAdmin: true, isProvider: true, isCustomer: false }),
    );
  });

  it('masque modifier et supprimer pour un client, sans filtre actif', () => {
    h.userId = undefined;
    h.error = null;
    h.filters = false;
    h.isAdmin.mockReturnValue(false);
    h.isProvider.mockReturnValue(false);
    h.isCustomer.mockReturnValue(true);
    render(<InvoicesPage />);
    expect(screen.queryByRole('button', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
    const first = h.useInvoices.mock.calls[0]?.[0] as { status?: string; userId?: string };
    expect(first.status).toBeUndefined();
    expect(first.userId).toBeUndefined();
  });
});
