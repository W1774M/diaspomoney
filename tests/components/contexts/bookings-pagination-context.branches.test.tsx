/**
 * BookingsPaginationContext : storage, URL, hors provider.
 */
import { act, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  pathname: '/dashboard/bookings',
  searchParams: new URLSearchParams(),
  replace: vi.fn(),
}));

const logger = vi.hoisted(() => ({ error: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: nav.replace }),
  usePathname: () => nav.pathname,
  useSearchParams: () => nav.searchParams,
}));

vi.mock('@/lib/logger', () => ({ logger }));

import {
  BookingsPaginationProvider,
  useBookingsPagination,
} from '@/contexts/BookingsPaginationContext';

function Probe() {
  const { currentPage, itemsPerPage, setCurrentPage, setItemsPerPage, getBookingsUrl } =
    useBookingsPagination();
  return (
    <div>
      <p>page {currentPage}</p>
      <p>size {itemsPerPage}</p>
      <p>url {getBookingsUrl()}</p>
      <button type="button" onClick={() => setCurrentPage(3)}>
        page3
      </button>
      <button type="button" onClick={() => setItemsPerPage(50)}>
        size50
      </button>
    </div>
  );
}

function wrap(ui: ReactNode) {
  return render(<BookingsPaginationProvider>{ui}</BookingsPaginationProvider>);
}

describe('BookingsPaginationContext — branches', () => {
  beforeEach(() => {
    nav.pathname = '/dashboard/bookings';
    nav.searchParams = new URLSearchParams();
    nav.replace.mockReset();
    logger.error.mockReset();
    window.localStorage.clear();
  });

  it('charge page et taille depuis l’URL / storage valides', () => {
    window.localStorage.setItem('bookings_items_per_page', '25');
    window.localStorage.setItem('bookings_current_page', '4');
    nav.searchParams = new URLSearchParams('p=2');
    wrap(<Probe />);
    expect(screen.getByText('page 2')).toBeInTheDocument();
    expect(screen.getByText('size 25')).toBeInTheDocument();
  });

  it('ignore storage invalide et paramètre p invalide, retombe sur 1 / 20', () => {
    window.localStorage.setItem('bookings_items_per_page', '7');
    window.localStorage.setItem('bookings_current_page', 'abc');
    nav.searchParams = new URLSearchParams('p=0');
    wrap(<Probe />);
    expect(screen.getByText('page 1')).toBeInTheDocument();
    expect(screen.getByText('size 20')).toBeInTheDocument();
  });

  it('ne synchronise pas hors /dashboard/bookings et met à jour l’URL', () => {
    nav.pathname = '/dashboard/other';
    const first = wrap(<Probe />);
    act(() => {
      screen.getByRole('button', { name: 'page3' }).click();
    });
    expect(nav.replace).not.toHaveBeenCalled();
    first.unmount();

    nav.pathname = '/dashboard/bookings';
    wrap(<Probe />);
    act(() => {
      screen.getByRole('button', { name: 'page3' }).click();
    });
    expect(nav.replace).toHaveBeenCalledWith('/dashboard/bookings?p=3');

    act(() => {
      screen.getByRole('button', { name: 'size50' }).click();
    });
    expect(screen.getByText('size 50')).toBeInTheDocument();
    expect(screen.getByText('page 1')).toBeInTheDocument();
  });

  it('construit getBookingsUrl depuis param ou storage et log les erreurs storage', () => {
    nav.searchParams = new URLSearchParams('p=5');
    const first = wrap(<Probe />);
    expect(screen.getByText('url /dashboard/bookings?p=5')).toBeInTheDocument();
    first.unmount();

    nav.pathname = '/dashboard/other';
    nav.searchParams = new URLSearchParams();
    window.localStorage.setItem('bookings_current_page', '8');
    const second = wrap(<Probe />);
    expect(screen.getByText('page 8')).toBeInTheDocument();
    expect(screen.getByText('url /dashboard/bookings?p=8')).toBeInTheDocument();
    second.unmount();

    nav.searchParams = new URLSearchParams('p=1');
    window.localStorage.clear();
    const third = wrap(<Probe />);
    expect(screen.getByText('url /dashboard/bookings')).toBeInTheDocument();
    third.unmount();

    const proto = Object.getPrototypeOf(window.localStorage);
    const setSpy = vi.spyOn(proto, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    nav.pathname = '/dashboard/bookings';
    nav.searchParams = new URLSearchParams();
    wrap(<Probe />);
    act(() => {
      screen.getByRole('button', { name: 'size50' }).click();
    });
    expect(logger.error).toHaveBeenCalledWith(
      { error: expect.any(Error) },
      'Error saving itemsPerPage to localStorage',
    );
    expect(logger.error).toHaveBeenCalledWith(
      { error: expect.any(Error) },
      'Error saving currentPage to localStorage',
    );
    setSpy.mockRestore();
  });

  it('réinitialise une page mémorisée et suit un paramètre d’URL modifié', () => {
    window.localStorage.setItem('bookings_current_page', '4');
    nav.searchParams = new URLSearchParams();
    const reset = wrap(<Probe />);
    expect(screen.getByText('page 1')).toBeInTheDocument();
    reset.unmount();

    nav.searchParams = new URLSearchParams('p=2');
    const view = wrap(<Probe />);
    expect(screen.getByText('page 2')).toBeInTheDocument();
    nav.searchParams = new URLSearchParams('p=6');
    view.rerender(
      <BookingsPaginationProvider>
        <Probe />
      </BookingsPaginationProvider>,
    );
    expect(screen.getByText('page 6')).toBeInTheDocument();
  });

  it('journalise une lecture de localStorage impossible', () => {
    const proto = Object.getPrototypeOf(window.localStorage);
    const getSpy = vi.spyOn(proto, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    wrap(<Probe />);
    expect(screen.getByText('page 1')).toBeInTheDocument();
    expect(screen.getByText('size 20')).toBeInTheDocument();
    expect(logger.error).toHaveBeenCalledWith(
      { error: expect.any(Error) },
      'Error reading itemsPerPage from localStorage',
    );
    getSpy.mockRestore();
  });

  it('jette hors provider', () => {
    expect(() => renderHook(() => useBookingsPagination())).toThrow(
      /must be used within a BookingsPaginationProvider/,
    );
  });
});
