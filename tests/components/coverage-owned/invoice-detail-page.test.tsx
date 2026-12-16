/**
 * Détail d'une facture : chargement, absence, erreur et actions.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() },
  params: { id: 'fac-1' },
  searchParams: new URLSearchParams(),
}));

const auth = vi.hoisted(() => ({ admin: true }));

const facture = vi.hoisted(() => ({
  invoice: null as Record<string, unknown> | null,
  loading: false,
  error: null as string | null,
  downloadInvoice: vi.fn(),
  sendInvoiceByEmail: vi.fn(),
  isDownloading: false,
  isSending: false,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/dashboard/invoices/fac-1',
  useSearchParams: () => nav.searchParams,
  useParams: () => nav.params,
}));

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => ({ isAdmin: () => auth.admin }),
}));

vi.mock('@/hooks/invoices', () => ({
  useInvoice: () => ({
    invoice: facture.invoice,
    loading: facture.loading,
    error: facture.error,
  }),
  useInvoiceActions: () => ({
    downloadInvoice: facture.downloadInvoice,
    sendInvoiceByEmail: facture.sendInvoiceByEmail,
    isDownloading: facture.isDownloading,
    isSending: facture.isSending,
  }),
}));

import InvoiceDetailPage from '@/app/dashboard/invoices/[id]/page';

const complete = {
  _id: 'fac-1',
  invoiceNumber: 'F-2026-14',
  customerId: 'client-1',
  providerId: 'prestataire-9',
  userId: 'auteur-3',
  amount: 150,
  currency: 'EUR',
  status: 'PAID',
  issueDate: new Date(2026, 0, 10),
  dueDate: new Date(2026, 1, 10),
  paidDate: new Date(2026, 0, 20),
  createdAt: new Date(2026, 0, 10),
  notes: 'Paiement reçu par virement',
  items: [
    { description: 'Consultation', quantity: 2, unitPrice: 50, total: 100 },
    { description: 'Suivi', quantity: 1, unitPrice: 50, total: 50 },
  ],
};

describe('Page de détail de facture', () => {
  beforeEach(() => {
    auth.admin = true;
    facture.invoice = null;
    facture.loading = false;
    facture.error = null;
    facture.isDownloading = false;
    facture.isSending = false;
    facture.downloadInvoice.mockReset();
    facture.sendInvoiceByEmail.mockReset();
    window.print = vi.fn();
    nav.params.id = 'fac-1';
  });

  it('affiche le chargement', () => {
    facture.loading = true;
    render(<InvoiceDetailPage />);
    expect(screen.getByText('Chargement de la facture...')).toBeInTheDocument();
  });

  it('affiche une erreur puis une facture introuvable', () => {
    facture.error = 'Accès refusé';
    const vue = render(<InvoiceDetailPage />);
    expect(screen.getByText('Accès refusé')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Retour aux factures/ })).toHaveAttribute('href', '/dashboard/invoices');
    vue.unmount();

    facture.error = null;
    render(<InvoiceDetailPage />);
    expect(screen.getByText('Facture non trouvée')).toBeInTheDocument();
  });

  it('affiche une facture riche et lance le téléchargement, l impression et l envoi', () => {
    facture.invoice = complete;
    render(<InvoiceDetailPage />);

    expect(screen.getByRole('heading', { name: 'Facture F-2026-14' })).toBeInTheDocument();
    expect(screen.getAllByText('PAID').length).toBeGreaterThan(0);
    expect(screen.getByText('Consultation')).toBeInTheDocument();
    expect(screen.getByText('Paiement reçu par virement')).toBeInTheDocument();
    expect(screen.getByText('prestataire-9')).toBeInTheDocument();
    expect(screen.getByText('Date de paiement')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Modifier/ })).toHaveAttribute('href', '/dashboard/invoices/fac-1/edit');

    fireEvent.click(screen.getAllByRole('button', { name: /Télécharger/ })[0]!);
    fireEvent.click(screen.getAllByRole('button', { name: 'Imprimer' })[0]!);
    fireEvent.click(screen.getAllByRole('button', { name: /^Envoyer$/ })[0]!);
    expect(facture.downloadInvoice).toHaveBeenCalledWith('fac-1');
    expect(window.print).toHaveBeenCalledOnce();
    expect(facture.sendInvoiceByEmail).toHaveBeenCalledWith('fac-1');
  });

  it('masque les blocs optionnels et n agit pas sans identifiant', () => {
    auth.admin = false;
    facture.isDownloading = true;
    facture.isSending = true;
    facture.invoice = {
      ...complete,
      _id: '',
      status: 'WEIRD',
      paidDate: undefined,
      notes: '',
      providerId: '',
      items: [],
    };
    render(<InvoiceDetailPage />);
    expect(screen.queryByRole('link', { name: /Modifier/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Date de paiement')).not.toBeInTheDocument();
    expect(screen.queryByText('Notes')).not.toBeInTheDocument();
    expect(screen.queryByText('Prestataire ID')).not.toBeInTheDocument();
    expect(screen.getAllByText('Téléchargement...').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Envoi...').length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', { name: /Téléchargement/ })[0]!);
    expect(facture.downloadInvoice).not.toHaveBeenCalled();
  });
});
