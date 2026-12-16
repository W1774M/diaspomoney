/**
 * Pagination des réservations : page d'URL, stockage local, lien de retour.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { replace, searchParamsGet, searchParams, pathname } = vi.hoisted(() => {
  const searchParamsGet = vi.fn((_key: string) => null as string | null);
  const searchParams = {
    get: searchParamsGet,
    toString: () => {
      const page = searchParamsGet('p');
      return page ? `p=${page}` : '';
    },
  };
  return {
    replace: vi.fn(),
    searchParamsGet,
    searchParams,
    pathname: { current: '/dashboard/bookings' },
  };
});

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => searchParams,
  usePathname: () => pathname.current,
}));

import {
  BookingsPaginationProvider,
  useBookingsPagination,
} from '@/contexts/BookingsPaginationContext';

function Probe() {
  const pagination = useBookingsPagination();
  return (
    <div>
      <span data-testid="page">page {pagination.currentPage}</span>
      <span data-testid="taille">taille {pagination.itemsPerPage}</span>
      <span data-testid="lien">lien {pagination.getBookingsUrl()}</span>
      <button type="button" onClick={() => pagination.setCurrentPage(3)}>
        page 3
      </button>
      <button type="button" onClick={() => pagination.setItemsPerPage(50)}>
        taille 50
      </button>
    </div>
  );
}

describe('BookingsPaginationProvider', () => {
  beforeEach(() => {
    localStorage.clear();
    replace.mockReset();
    searchParamsGet.mockReset();
    searchParamsGet.mockReturnValue(null);
    pathname.current = '/dashboard/bookings';
  });

  it('lit la page dans l’URL et la taille en mémoire', () => {
    localStorage.setItem('bookings_items_per_page', '15');
    searchParamsGet.mockImplementation((key: string) => (key === 'p' ? '2' : null));
    render(
      <BookingsPaginationProvider>
        <Probe />
      </BookingsPaginationProvider>,
    );
    expect(screen.getByTestId('page')).toHaveTextContent('page 2');
    expect(screen.getByTestId('taille')).toHaveTextContent('taille 15');
    expect(screen.getByTestId('lien')).toHaveTextContent('lien /dashboard/bookings?p=2');
  });

  it('garde la page mémorisée hors de la liste et réinitialise quand la taille change', () => {
    pathname.current = '/dashboard/bookings/b1';
    localStorage.setItem('bookings_items_per_page', '7');
    localStorage.setItem('bookings_current_page', '4');
    render(
      <BookingsPaginationProvider>
        <Probe />
      </BookingsPaginationProvider>,
    );
    expect(screen.getByTestId('page')).toHaveTextContent('page 4');
    expect(screen.getByTestId('taille')).toHaveTextContent('taille 20');

    fireEvent.click(screen.getByRole('button', { name: 'page 3' }));
    expect(screen.getByTestId('page')).toHaveTextContent('page 3');

    fireEvent.click(screen.getByRole('button', { name: 'taille 50' }));
    expect(screen.getByTestId('page')).toHaveTextContent('page 1');
    expect(screen.getByTestId('taille')).toHaveTextContent('taille 50');
  });

  it('écrit la page dans l’URL de la liste', () => {
    render(
      <BookingsPaginationProvider>
        <Probe />
      </BookingsPaginationProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'page 3' }));
    expect(replace).toHaveBeenCalledWith('/dashboard/bookings?p=3');
  });

  it('exige le provider', () => {
    expect(() => render(<Probe />)).toThrow(/BookingsPaginationProvider/);
  });
});
