/**
 * Nouvelle facture : articles, totaux et création.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
  search: new URLSearchParams(),
  params: {} as Record<string, string>,
}));
const inv = vi.hoisted(() => ({
  creating: false,
  usersLoading: false,
  customers: [] as Array<{ id: string; label: string }>,
  providers: [] as Array<{ id: string; label: string }>,
  created: { _id: 'inv-1' } as { _id: string } | null,
  create: vi.fn(async (_payload: Record<string, unknown>) => inv.created),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/dashboard/invoices/new',
  useSearchParams: () => nav.search,
  useParams: () => nav.params,
}));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock('@/hooks/invoices', () => ({
  useInvoiceCreate: () => ({ createInvoice: inv.create, creating: inv.creating }),
  useInvoiceUsers: () => ({
    customers: inv.customers,
    providers: inv.providers,
    loading: inv.usersLoading,
  }),
}));

import NewInvoicePage from '@/app/dashboard/invoices/new/page';

function submit() {
  fireEvent.submit(screen.getByRole('button', { name: /Créer la facture|Création/ }).closest('form')!);
}

describe('Page nouvelle facture', () => {
  beforeEach(() => {
    inv.creating = false;
    inv.usersLoading = false;
    inv.customers = [{ id: 'c1', label: 'Awa Diop' }];
    inv.providers = [{ id: 'p1', label: 'Clinique Nord' }];
    inv.created = { _id: 'inv-1' };
    inv.create.mockClear();
    nav.router.push.mockReset();
  });

  it('indique le chargement des comptes et bloque l’envoi', () => {
    inv.usersLoading = true;
    inv.creating = true;
    render(<NewInvoicePage />);
    expect(screen.getAllByRole('option', { name: 'Chargement...' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Création...' })).toBeDisabled();
    expect(screen.getByRole('link', { name: /Retour aux factures/ })).toHaveAttribute('href', '/dashboard/invoices');
  });

  it('ignore une facture sans article valable', () => {
    render(<NewInvoicePage />);
    fireEvent.change(screen.getByLabelText('Quantité'), { target: { value: '' } });
    submit();
    expect(inv.create).not.toHaveBeenCalled();
  });

  it('ajoute, calcule, retire un article puis crée la facture', async () => {
    render(<NewInvoicePage />);
    expect(screen.getByRole('option', { name: 'Sélectionner un client' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Awa Diop' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: "Supprimer l'article" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Numéro de facture'), { target: { value: 'FACT-1' } });
    fireEvent.change(screen.getByLabelText('Client'), { target: { value: 'c1' } });
    fireEvent.change(screen.getByLabelText('Prestataire'), { target: { value: 'p1' } });
    fireEvent.change(screen.getByLabelText('Devise'), { target: { value: 'USD' } });
    fireEvent.change(screen.getByLabelText('Statut'), { target: { value: 'PAID' } });
    fireEvent.change(screen.getByLabelText("Date d'émission"), { target: { value: '2026-04-01' } });
    fireEvent.change(screen.getByLabelText("Date d'échéance"), { target: { value: '2026-05-01' } });
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Merci' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Consultation' } });
    fireEvent.change(screen.getByLabelText('Quantité'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Prix unitaire'), { target: { value: '10' } });
    expect(screen.getByText(/Total:/).textContent).toMatch(/20/);

    fireEvent.click(screen.getByRole('button', { name: /Ajouter un article/ }));
    const descriptions = screen.getAllByLabelText('Description');
    fireEvent.change(descriptions[1]!, { target: { value: 'Radio' } });
    fireEvent.change(screen.getAllByLabelText('Prix unitaire')[1]!, { target: { value: '5' } });
    expect(screen.getByText(/Total:/).textContent).toMatch(/25/);

    fireEvent.click(screen.getAllByRole('button', { name: "Supprimer l'article" })[0]!);
    expect(screen.getAllByLabelText('Description')).toHaveLength(1);
    expect(screen.getByDisplayValue('Radio')).toBeInTheDocument();

    submit();
    expect(inv.create).toHaveBeenCalledWith(expect.objectContaining({
      invoiceNumber: 'FACT-1',
      customerId: 'c1',
      providerId: 'p1',
      currency: 'USD',
      status: 'PAID',
      notes: 'Merci',
      items: [expect.objectContaining({ description: 'Radio', quantity: 1, unitPrice: 5, total: 5 })],
    }));
    const firstPayload = inv.create.mock.calls[0]![0];
    expect(firstPayload['issueDate']).toBeInstanceOf(Date);
    expect(firstPayload['dueDate']).toBeInstanceOf(Date);
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/dashboard/invoices/inv-1'));

    fireEvent.change(screen.getByLabelText('Numéro de facture'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Prestataire'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText("Date d'émission"), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText("Date d'échéance"), { target: { value: '' } });
    inv.created = null;
    submit();
    await waitFor(() => expect(inv.create).toHaveBeenCalledTimes(2));
    const payload = inv.create.mock.calls[1]![0];
    expect(payload['invoiceNumber']).toBeUndefined();
    expect(payload['providerId']).toBeUndefined();
    expect(payload['notes']).toBeUndefined();
    expect(payload['issueDate']).toBeUndefined();
    expect(payload['dueDate']).toBeUndefined();
    expect(nav.router.push).toHaveBeenCalledTimes(1);
  });
});
