/**
 * Liste des réservations : vues, filtres de rôle, tri et annulation.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { push, auth, bookings, filters, cancel, pagination, confirmer } = vi.hoisted(() => ({
  push: vi.fn(),
  auth: { user: { roles: ['PROVIDER', 'CUSTOMER'] as string[] } },
  bookings: {
    bookings: [{ _id: 'b1' }],
    loading: false,
    error: null as string | null,
    total: 2,
  },
  filters: {
    filters: { searchTerm: 'awa', status: 'ALL', paymentStatus: 'ALL' },
    updateFilter: vi.fn(),
    clearFilters: vi.fn(),
    hasActiveFilters: true,
  },
  cancel: { cancelBooking: vi.fn(), loading: false },
  pagination: {
    currentPage: 1,
    itemsPerPage: 20,
    setCurrentPage: vi.fn(),
    setItemsPerPage: vi.fn(),
  },
  confirmer: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));
vi.mock('@/hooks', () => ({
  useBookings: () => bookings,
}));
vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => auth,
}));
vi.mock('@/hooks/bookings', () => ({
  useBookingFilters: () => filters,
  useBookingCancel: () => cancel,
}));
vi.mock('@/contexts/BookingsPaginationContext', () => ({
  useBookingsPagination: () => pagination,
}));
vi.mock('@/components/ui/ConfirmProvider', () => ({
  useConfirm: () => confirmer,
}));
vi.mock('../../../components/bookings/BookingsHeader', () => ({
  default: () => <div>entête</div>,
}));
vi.mock('../../../components/bookings/BookingsSearch', () => ({
  default: ({ setSearchTerm }: { setSearchTerm: (value: string) => void }) => (
    <button type="button" onClick={() => setSearchTerm('fatou')}>
      chercher
    </button>
  ),
}));
vi.mock('../../../components/bookings/BookingsTable', () => ({
  default: ({
    bookings: rows,
    onView,
    onEdit,
    onCancel,
    onSort,
  }: {
    bookings: Array<{ _id: string }>;
    onView: (booking: { _id: string }) => void;
    onEdit: (booking: { _id: string }) => void;
    onCancel: (booking: { _id: string }) => void;
    onSort: (field: string) => void;
  }) => (
    <div>
      <button type="button" onClick={() => onView(rows[0]!)}>voir</button>
      <button type="button" onClick={() => onEdit(rows[0]!)}>modifier</button>
      <button type="button" onClick={() => onCancel(rows[0]!)}>annuler</button>
      <button type="button" onClick={() => onSort('reservationNumber')}>tri numéro</button>
      <button type="button" onClick={() => onSort('status')}>tri statut</button>
    </div>
  ),
}));
vi.mock('../../../components/bookings/Pagination', () => ({
  default: ({ onPageChange }: { onPageChange: (page: number) => void }) => (
    <button type="button" onClick={() => onPageChange(2)}>
      page suivante
    </button>
  ),
}));

import BookingsPage from '@/components/bookings/BookingsPage';

describe('BookingsPage', () => {
  beforeEach(() => {
    push.mockReset();
    auth.user = { roles: ['PROVIDER', 'CUSTOMER'] };
    bookings.loading = false;
    bookings.error = null;
    bookings.total = 2;
    filters.hasActiveFilters = true;
    cancel.loading = false;
    pagination.currentPage = 1;
    pagination.setCurrentPage.mockReset();
    pagination.setItemsPerPage.mockReset();
    confirmer.mockReset();
    confirmer.mockResolvedValue(true);
    cancel.cancelBooking.mockReset();
    window.scrollTo = vi.fn();
  });

  it('propose les deux vues, filtre le rôle et pilote le tableau', async () => {
    render(<BookingsPage />);
    expect(screen.getByText(/2 rendez-vous trouvés/)).toBeInTheDocument();
    expect(screen.getByText(/en tant que client/)).toBeInTheDocument();
    expect(screen.getByText('Filtres appliqués')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'En tant que prestataire' }));
    expect(screen.getByText(/en tant que prestataire/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Client' }));
    fireEvent.click(screen.getByRole('button', { name: 'Prestataire' }));
    fireEvent.click(screen.getByRole('button', { name: 'chercher' }));
    fireEvent.change(screen.getByTitle('Filtrer par statut'), { target: { value: 'CONFIRMED' } });
    fireEvent.change(screen.getByTitle('Filtrer par statut de paiement'), { target: { value: 'PENDING' } });
    fireEvent.click(screen.getByRole('button', { name: 'Réinitialiser' }));
    fireEvent.change(screen.getByLabelText(/Éléments par page/), { target: { value: '50' } });
    expect(pagination.setItemsPerPage).toHaveBeenCalledWith(50);

    fireEvent.click(screen.getByRole('button', { name: 'voir' }));
    expect(push).toHaveBeenCalledWith('/dashboard/bookings/b1');
    fireEvent.click(screen.getByRole('button', { name: 'modifier' }));
    expect(push).toHaveBeenCalledWith('/dashboard/bookings/b1/edit');
    fireEvent.click(screen.getByRole('button', { name: 'tri numéro' }));
    fireEvent.click(screen.getByRole('button', { name: 'tri statut' }));
    fireEvent.click(screen.getByRole('button', { name: 'page suivante' }));
    expect(window.scrollTo).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'annuler' }));
    await vi.waitFor(() => expect(cancel.cancelBooking).toHaveBeenCalledWith('b1'));
    confirmer.mockResolvedValue(false);
    fireEvent.click(screen.getByRole('button', { name: 'annuler' }));
  });

  it('masque le changement de vue pour un administrateur', () => {
    auth.user = { roles: ['ADMIN', 'CSM', 'PROVIDER', 'CUSTOMER'] };
    bookings.total = 1;
    filters.hasActiveFilters = false;
    render(<BookingsPage />);
    expect(screen.queryByText('En tant que client')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Admin' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'CSM' })).toBeInTheDocument();
    expect(screen.getByText('1 rendez-vous trouvé')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'CSM' }));
  });

  it('n’affiche pas la pagination pendant le chargement', () => {
    auth.user = { roles: [] };
    bookings.loading = true;
    bookings.total = 0;
    render(<BookingsPage />);
    expect(screen.queryByRole('button', { name: 'page suivante' })).not.toBeInTheDocument();
  });
});
