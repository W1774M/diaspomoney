/**
 * Reçus de paiement : chargement, filtres, tri et actions.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
  search: new URLSearchParams(),
  params: {} as Record<string, string>,
}));
const pay = vi.hoisted(() => ({
  receipts: [] as Array<Record<string, unknown>>,
  loading: false,
  error: null as string | null,
  refetch: vi.fn(),
  download: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/dashboard/payment-receipts',
  useSearchParams: () => nav.search,
  useParams: () => nav.params,
}));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock('@/hooks/payments', () => ({
  usePaymentReceipts: () => ({
    receipts: pay.receipts,
    loading: pay.loading,
    error: pay.error,
    refetch: pay.refetch,
  }),
}));
vi.mock('@/hooks/invoices', () => ({
  useInvoiceActions: () => ({ downloadInvoice: pay.download }),
}));
vi.mock('@/components/payments', () => ({
  PaymentReceiptFilters: (props: {
    searchTerm: string;
    onSearchChange: (value: string) => void;
    statusFilter: string;
    onStatusFilterChange: (value: string) => void;
    sortBy: string;
    onSortByChange: (value: 'date' | 'amount' | 'service') => void;
    sortOrder: 'asc' | 'desc';
    onSortOrderChange: (value: 'asc' | 'desc') => void;
  }) => (
    <div>
      <input aria-label="Recherche reçus" value={props.searchTerm} onChange={(event) => props.onSearchChange(event.target.value)} />
      <select aria-label="Statut des reçus" value={props.statusFilter} onChange={(event) => props.onStatusFilterChange(event.target.value)}>
        <option value="all">tous</option>
        <option value="paid">paid</option>
        <option value="pending">pending</option>
        <option value="absent">absent</option>
      </select>
      <select aria-label="Tri des reçus" value={props.sortBy} onChange={(event) => props.onSortByChange(event.target.value as 'date' | 'amount' | 'service')}>
        <option value="date">date</option>
        <option value="amount">amount</option>
        <option value="service">service</option>
      </select>
      <button type="button" onClick={() => props.onSortOrderChange(props.sortOrder === 'desc' ? 'asc' : 'desc')}>
        Inverser le tri
      </button>
    </div>
  ),
  PaymentReceiptCard: ({
    receipt,
    onView,
    onDownload,
  }: {
    receipt: { id: string; invoiceNumber: string };
    onView: (receipt: { id: string }) => void;
    onDownload: (receipt: { id: string }) => void;
  }) => (
    <article>
      <h3>{receipt.invoiceNumber}</h3>
      <button type="button" onClick={() => onView(receipt)}>Voir {receipt.invoiceNumber}</button>
      <button type="button" onClick={() => onDownload(receipt)}>Télécharger {receipt.invoiceNumber}</button>
    </article>
  ),
  PaymentStats: ({ totalPaid, pendingCount, receiptsCount }: { totalPaid: number; pendingCount: number; receiptsCount: number }) => (
    <p>{`stats ${totalPaid}/${pendingCount}/${receiptsCount}`}</p>
  ),
}));

import PaymentReceiptsPage from '@/app/dashboard/payment-receipts/page';

function receipt(partial: Record<string, unknown>) {
  return {
    id: 'r1',
    invoiceNumber: 'INV-1',
    amount: 10,
    currency: 'EUR',
    status: 'paid',
    paymentMethod: 'card',
    service: 'Alpha',
    provider: 'Zoo',
    date: '2026-01-01',
    description: 'Soin',
    downloadUrl: '/r1',
    ...partial,
  };
}

function order() {
  return screen.getAllByRole('heading', { level: 3 }).map((node) => node.textContent);
}

describe('Page des reçus de paiement', () => {
  beforeEach(() => {
    pay.receipts = [];
    pay.loading = false;
    pay.error = null;
    pay.refetch.mockReset();
    pay.download.mockReset();
    nav.router.push.mockReset();
  });

  it('affiche le chargement, l’erreur et l’absence de reçu', () => {
    pay.loading = true;
    const view = render(<PaymentReceiptsPage />);
    expect(screen.getByText('Chargement des reçus...')).toBeInTheDocument();
    expect(screen.getByText('0 reçu')).toBeInTheDocument();

    pay.loading = false;
    pay.error = 'Lecture impossible';
    view.rerender(<PaymentReceiptsPage />);
    expect(screen.getByText('Lecture impossible')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(pay.refetch).toHaveBeenCalled();

    pay.error = null;
    view.rerender(<PaymentReceiptsPage />);
    expect(screen.getByRole('heading', { name: 'Aucun reçu de paiement' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Retour au tableau de bord/ })).toHaveAttribute('href', '/dashboard');
  });

  it('trie, filtre et ouvre un reçu', () => {
    pay.receipts = [
      receipt({}),
      receipt({
        id: 'r2',
        invoiceNumber: 'INV-2',
        amount: 50,
        status: 'pending',
        service: 'Zebra',
        provider: 'Amy',
        date: '2026-06-01',
      }),
      receipt({
        id: '',
        invoiceNumber: 'INV-3',
        amount: 20,
        status: 'failed',
        service: 'Middle',
        provider: 'Bob',
        date: '2026-03-01',
      }),
    ];
    render(<PaymentReceiptsPage />);
    expect(screen.getByText('3 reçus')).toBeInTheDocument();
    expect(order()).toEqual(['INV-2', 'INV-3', 'INV-1']);
    expect(screen.getByText('stats 10/1/3')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Inverser le tri' }));
    expect(order()).toEqual(['INV-1', 'INV-3', 'INV-2']);

    fireEvent.change(screen.getByLabelText('Tri des reçus'), { target: { value: 'amount' } });
    expect(order()).toEqual(['INV-1', 'INV-3', 'INV-2']);
    fireEvent.click(screen.getByRole('button', { name: 'Inverser le tri' }));
    expect(order()[0]).toBe('INV-2');

    fireEvent.change(screen.getByLabelText('Tri des reçus'), { target: { value: 'service' } });
    fireEvent.click(screen.getByRole('button', { name: 'Inverser le tri' }));
    expect(order()).toEqual(['INV-1', 'INV-3', 'INV-2']);

    fireEvent.change(screen.getByLabelText('Recherche reçus'), { target: { value: 'amy' } });
    expect(order()).toEqual(['INV-2']);
    fireEvent.change(screen.getByLabelText('Recherche reçus'), { target: { value: 'alpha' } });
    expect(order()).toEqual(['INV-1']);
    fireEvent.change(screen.getByLabelText('Recherche reçus'), { target: { value: 'inv-3' } });
    expect(order()).toEqual(['INV-3']);

    fireEvent.change(screen.getByLabelText('Recherche reçus'), { target: { value: 'zzz' } });
    expect(screen.getByRole('heading', { name: 'Aucun reçu trouvé' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    expect(order()).toHaveLength(3);

    fireEvent.change(screen.getByLabelText('Statut des reçus'), { target: { value: 'absent' } });
    expect(screen.getByRole('heading', { name: 'Aucun reçu trouvé' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Effacer les filtres' }));

    fireEvent.click(screen.getByRole('button', { name: 'Voir INV-1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger INV-1' }));
    expect(nav.router.push).toHaveBeenCalledWith('/dashboard/invoices/r1');
    expect(pay.download).toHaveBeenCalledWith('r1');

    fireEvent.click(screen.getByRole('button', { name: 'Voir INV-3' }));
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger INV-3' }));
    expect(nav.router.push).toHaveBeenCalledTimes(1);
    expect(pay.download).toHaveBeenCalledTimes(1);
  });
});
