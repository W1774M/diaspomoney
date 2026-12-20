/**
 * Onglets factures : rôles, masquage à un seul onglet, et sélection.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import InvoicesTabs from '@/components/invoices/InvoicesTabs';

describe('InvoicesTabs', () => {
  it('reste vide avec un seul rôle, puis affiche et active les onglets', () => {
    const setActiveTab = vi.fn();
    const { container, rerender } = render(
      <InvoicesTabs
        activeTab="all"
        setActiveTab={setActiveTab}
        isAdmin
        isProvider={false}
        isCustomer={false}
      />,
    );
    expect(container).toBeEmptyDOMElement();

    rerender(
      <InvoicesTabs
        activeTab="as-provider"
        setActiveTab={setActiveTab}
        isAdmin={false}
        isProvider
        isCustomer={false}
      />,
    );
    expect(container).toBeEmptyDOMElement();

    rerender(
      <InvoicesTabs
        activeTab="as-customer"
        setActiveTab={setActiveTab}
        isAdmin={false}
        isProvider={false}
        isCustomer
      />,
    );
    expect(container).toBeEmptyDOMElement();

    rerender(
      <InvoicesTabs
        activeTab="all"
        setActiveTab={setActiveTab}
        isAdmin
        isProvider
        isCustomer
      />,
    );
    expect(screen.getByRole('button', { name: 'Toutes les factures' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mes factures (prestataire)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mes factures (client)' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Mes factures (client)' }));
    expect(setActiveTab).toHaveBeenCalledWith('as-customer');

    rerender(
      <InvoicesTabs
        activeTab="as-customer"
        setActiveTab={setActiveTab}
        isAdmin
        isProvider
        isCustomer
      />,
    );
    expect(screen.getByRole('button', { name: 'Mes factures (client)' }).className).toContain(
      'border-brand-600',
    );
  });
});
