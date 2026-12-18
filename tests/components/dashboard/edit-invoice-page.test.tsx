/**
 * Édition d'une facture : chargement, formulaire, articles et sauvegarde.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const gate = vi.hoisted(() => ({ roles: undefined as string[] | undefined }));
const nav = vi.hoisted(() => {
  const params = { id: 'inv-1' };
  const router = { push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() };
  return { params, router };
});
const state = vi.hoisted(() => ({
  invoice: null as Record<string, unknown> | null,
  invoiceLoading: false,
  usersLoading: false,
  invoiceError: null as string | null,
  updateError: null as string | null,
  saving: false,
  user: { id: 'admin-1' } as { id?: string },
  customers: [] as Array<{ id: string; label: string }>,
  providers: [] as Array<{ id: string; label: string }>,
  updateInvoice: vi.fn<(id: string, payload: Record<string, unknown>) => Promise<{ id: string }>>(
    () => Promise.resolve({ id: 'inv-1' }),
  ),
  seenId: null as string | null,
}));

vi.mock('next/navigation', () => ({
  useParams: () => nav.params,
  useRouter: () => nav.router,
  usePathname: () => '/dashboard/invoices/inv-1/edit',
  useSearchParams: () => searchParams,
}));
const searchParams = vi.hoisted(() => ({ get: (_key: string) => null as string | null }));

vi.mock('@/components/auth', () => ({
  AuthorizedRoute: ({ children, roles }: { children: ReactNode; roles?: string[] }) => {
    gate.roles = roles;
    return <>{children}</>;
  },
}));
vi.mock('@/hooks/auth/useAuth', () => ({
  useAuth: () => ({ user: state.user }),
}));
vi.mock('@/hooks/invoices', () => ({
  useInvoice: (id: string | null) => {
    state.seenId = id;
    return { invoice: state.invoice, loading: state.invoiceLoading, error: state.invoiceError };
  },
  useInvoiceEdit: () => ({
    updateInvoice: state.updateInvoice,
    saving: state.saving,
    error: state.updateError,
  }),
  useInvoiceUsers: () => ({
    customers: state.customers,
    providers: state.providers,
    loading: state.usersLoading,
  }),
}));

import EditInvoicePage from '../../../app/dashboard/invoices/[id]/edit/page';

const fullInvoice = {
  invoiceNumber: 'FACT-2024-001',
  customerId: 'c1',
  providerId: 'p1',
  currency: 'EUR',
  status: 'PAID',
  issueDate: new Date('2024-06-01T00:00:00.000Z'),
  dueDate: new Date('2024-06-30T00:00:00.000Z'),
  paidDate: new Date('2024-06-15T00:00:00.000Z'),
  notes: 'Merci',
  items: [
    { description: 'Consultation', quantity: 2, unitPrice: 50, total: 100 },
    { description: 'Suivi', quantity: 1, unitPrice: 20, total: 20 },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  nav.params.id = 'inv-1';
  state.invoice = fullInvoice;
  state.invoiceLoading = false;
  state.usersLoading = false;
  state.invoiceError = null;
  state.updateError = null;
  state.saving = false;
  state.user = { id: 'admin-1' };
  state.customers = [
    { id: 'c1', label: 'Client A' },
    { id: 'c2', label: 'Client B' },
  ];
  state.providers = [{ id: 'p1', label: 'Dr House' }];
  state.updateInvoice.mockImplementation(() => Promise.resolve({ id: 'inv-1' }));
});

const renderPage = () => render(<EditInvoicePage />);

describe("Édition d'une facture", () => {
  it('protège la page et affiche le chargement', () => {
    state.invoiceLoading = true;
    const invoice = renderPage();
    expect(gate.roles).toEqual(['ADMIN']);
    expect(screen.getByText('Chargement...')).toBeInTheDocument();
    invoice.unmount();

    state.invoiceLoading = false;
    state.usersLoading = true;
    renderPage();
    expect(screen.getByText('Chargement...')).toBeInTheDocument();
  });

  it('affiche une erreur de chargement ou une facture absente', () => {
    state.invoiceError = 'Accès refusé';
    state.invoice = null;
    const failed = renderPage();
    expect(screen.getByText('Erreur de chargement')).toBeInTheDocument();
    expect(screen.getByText('Accès refusé')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour aux factures' })).toHaveAttribute('href', '/dashboard/invoices');
    failed.unmount();

    state.invoiceError = null;
    renderPage();
    expect(screen.getByText('Facture non trouvée')).toBeInTheDocument();
  });

  it('pré-remplit une facture incomplète via la date de paiement', async () => {
    state.invoice = {
      paymentDate: new Date('2024-07-01T00:00:00.000Z'),
      items: [],
    };
    renderPage();
    expect(await screen.findByLabelText('Date de paiement')).toHaveValue('2024-07-01');
    expect(screen.getByLabelText('Numéro de facture')).toHaveValue('');
    expect(screen.getByLabelText('Devise')).toHaveValue('EUR');
    expect(screen.getByLabelText('Statut')).toHaveValue('DRAFT');
    expect(screen.getByPlaceholderText("Description de l'article")).toHaveValue('');
    expect(screen.getByText('Client A')).toBeInTheDocument();
    expect(screen.getByText('Dr House')).toBeInTheDocument();
  });

  it('affiche la facture, modifie les articles et sauvegarde', async () => {
    state.updateError = 'Conflit de version';
    renderPage();
    expect(state.seenId).toBe('inv-1');
    expect(await screen.findByDisplayValue('FACT-2024-001')).toBeInTheDocument();
    expect(screen.getByText('Conflit de version')).toBeInTheDocument();
    expect(screen.getByText(/Modifier la Facture/)).toBeInTheDocument();
    expect(screen.getByDisplayValue('Merci')).toBeInTheDocument();
    expect(screen.getAllByTitle("Supprimer l'article")).toHaveLength(2);
    expect(screen.getByRole('link', { name: /Retour à la facture/ })).toHaveAttribute(
      'href',
      '/dashboard/invoices/inv-1',
    );

    fireEvent.click(screen.getByRole('button', { name: /Ajouter un article/ }));
    expect(screen.getAllByLabelText('Description')).toHaveLength(3);
    fireEvent.click(screen.getAllByTitle("Supprimer l'article")[0]!);
    expect(screen.getAllByLabelText('Description')).toHaveLength(2);

    fireEvent.change(screen.getByLabelText('Numéro de facture'), { target: { value: 'FACT-9' } });
    fireEvent.change(screen.getByLabelText('Client'), { target: { value: 'c2' } });
    fireEvent.change(screen.getByLabelText('Prestataire'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Devise'), { target: { value: 'USD' } });
    fireEvent.change(screen.getByLabelText('Statut'), { target: { value: 'CANCELLED' } });
    fireEvent.change(screen.getByLabelText("Date d'émission"), { target: { value: '2024-08-01' } });
    fireEvent.change(screen.getByLabelText("Date d'échéance"), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Date de paiement'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Note interne' } });

    const descriptions = screen.getAllByLabelText('Description');
    fireEvent.change(descriptions[0]!, { target: { value: 'Visite' } });
    const quantities = screen.getAllByLabelText('Quantité');
    const prices = screen.getAllByLabelText('Prix unitaire');
    fireEvent.change(quantities[0]!, { target: { value: '' } });
    fireEvent.change(prices[0]!, { target: { value: '' } });
    fireEvent.change(quantities[0]!, { target: { value: '3' } });
    fireEvent.change(prices[0]!, { target: { value: '10' } });

    await act(async () => {
      fireEvent.submit(document.querySelector('form')!);
    });

    expect(state.updateInvoice).toHaveBeenCalledTimes(1);
    expect(state.updateInvoice).toHaveBeenCalledWith(
      'inv-1',
      expect.objectContaining({
        invoiceNumber: 'FACT-9',
        customerId: 'c2',
        currency: 'USD',
        status: 'CANCELLED',
        notes: 'Note interne',
        userId: 'admin-1',
        amount: 30,
      }),
    );
    const payload = state.updateInvoice.mock.calls[0]![1];
    expect(payload['providerId']).toBeUndefined();
    expect(payload['issueDate']).toBeInstanceOf(Date);
    expect(payload['dueDate']).toBeUndefined();
    expect(payload['paidDate']).toBeUndefined();
    expect(nav.router.push).toHaveBeenCalledWith('/dashboard/invoices/inv-1');
  });

  it('affiche la sauvegarde en cours et ignore un échec ou un formulaire incomplet', async () => {
    state.saving = true;
    const saving = renderPage();
    expect(await screen.findByRole('button', { name: 'Sauvegarde...' })).toBeDisabled();
    saving.unmount();

    state.saving = false;
    state.updateInvoice.mockRejectedValueOnce(new Error('échec'));
    const failed = renderPage();
    await screen.findByDisplayValue('FACT-2024-001');
    await act(async () => {
      fireEvent.submit(document.querySelector('form')!);
    });
    expect(nav.router.push).not.toHaveBeenCalled();
    expect(state.updateInvoice).toHaveBeenCalledTimes(1);
    failed.unmount();

    state.user = {};
    const anonymous = renderPage();
    await screen.findByDisplayValue('FACT-2024-001');
    await act(async () => {
      fireEvent.submit(document.querySelector('form')!);
    });
    expect(state.updateInvoice).toHaveBeenCalledTimes(1);
    anonymous.unmount();

    state.user = { id: 'admin-1' };
    nav.params.id = '';
    renderPage();
    await screen.findByDisplayValue('FACT-2024-001');
    await act(async () => {
      fireEvent.submit(document.querySelector('form')!);
    });
    expect(state.updateInvoice).toHaveBeenCalledTimes(1);
    expect(state.seenId).toBeNull();
  });
});
