/**
 * Nouvelle adresse de facturation : aperçu, types et enregistrement.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() },
  params: { id: 'adresse' },
  searchParams: new URLSearchParams(),
}));

const api = vi.hoisted(() => ({
  createAddress: vi.fn(),
  saving: false,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/dashboard/payments/addresses/new',
  useSearchParams: () => nav.searchParams,
  useParams: () => nav.params,
}));

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

vi.mock('@/hooks/payments/useBillingAddressCreate', () => ({
  useBillingAddressCreate: () => ({ createAddress: api.createAddress, loading: api.saving }),
}));

vi.mock('react-international-phone', () => ({
  PhoneInput: ({ value, onChange }: { value: string; onChange: (valeur: string) => void }) => (
    <input aria-label="Téléphone" value={value} onChange={event => onChange(event.target.value)} />
  ),
}));

import NewAddressPage from '@/app/dashboard/payments/addresses/new/page';

describe('Page nouvelle adresse de facturation', () => {
  beforeEach(() => {
    api.saving = false;
    api.createAddress.mockReset();
    nav.router.push.mockReset();
  });

  it('affiche l aperçu vide et désactive l envoi', () => {
    render(<NewAddressPage />);
    expect(screen.getByRole('heading', { name: 'Ajouter une adresse de facturation' })).toBeInTheDocument();
    expect(screen.getByText("Nom de l'adresse")).toBeInTheDocument();
    expect(screen.getAllByText('France').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: "Ajouter l'adresse" })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Annuler' })).toHaveAttribute('href', '/dashboard/payments');
  });

  it('renseigne une adresse de travail et l enregistre', async () => {
    api.createAddress.mockResolvedValue({ id: 'adr-1' });
    render(<NewAddressPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Travail' }));
    fireEvent.click(screen.getByRole('button', { name: 'Autre' }));
    fireEvent.click(screen.getByRole('button', { name: 'Domicile' }));
    fireEvent.click(screen.getByRole('button', { name: 'Travail' }));

    fireEvent.change(screen.getByLabelText(/Nom de l'adresse/), { target: { value: 'Bureau Dakar' } });
    fireEvent.change(screen.getByLabelText('Adresse *'), { target: { value: '10 avenue Pompidou' } });
    fireEvent.change(screen.getByLabelText("Complément d'adresse"), { target: { value: 'Étage 3' } });
    fireEvent.change(screen.getByLabelText('Ville *'), { target: { value: 'Dakar' } });
    fireEvent.change(screen.getByLabelText('État/Région'), { target: { value: 'Dakar' } });
    fireEvent.change(screen.getByLabelText('Code postal *'), { target: { value: '12500' } });
    fireEvent.change(screen.getByLabelText('Pays *'), { target: { value: 'Belgique' } });
    fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '+221770000000' } });
    fireEvent.click(screen.getByLabelText(/adresse de facturation par défaut/));

    expect(screen.getByText('Étage 3')).toBeInTheDocument();
    expect(screen.getByText('12500 Dakar, Dakar')).toBeInTheDocument();
    expect(screen.getByText('+221770000000')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: "Ajouter l'adresse" }));
    await waitFor(() => expect(api.createAddress).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Bureau Dakar',
      address: '10 avenue Pompidou',
      address2: 'Étage 3',
      city: 'Dakar',
      state: 'Dakar',
      postalCode: '12500',
      country: 'Belgique',
      phone: '+221770000000',
      isDefault: true,
      type: 'work',
    })));
    expect(nav.router.push).toHaveBeenCalledWith('/dashboard/payments');
  });

  it('reste sur la page si la création échoue et montre l enregistrement', () => {
    api.saving = true;
    const vue = render(<NewAddressPage />);
    expect(screen.getByRole('button', { name: 'Ajout en cours...' })).toBeDisabled();
    vue.unmount();

    api.saving = false;
    api.createAddress.mockResolvedValue(null);
    render(<NewAddressPage />);
    fireEvent.change(screen.getByLabelText(/Nom de l'adresse/), { target: { value: 'Maison' } });
    fireEvent.change(screen.getByLabelText('Adresse *'), { target: { value: '1 rue' } });
    fireEvent.change(screen.getByLabelText('Ville *'), { target: { value: 'Lyon' } });
    fireEvent.change(screen.getByLabelText('Code postal *'), { target: { value: '69001' } });
    fireEvent.click(screen.getByRole('button', { name: "Ajouter l'adresse" }));
    expect(nav.router.push).not.toHaveBeenCalled();
  });
});
