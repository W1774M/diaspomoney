/**
 * Liste des prestataires services : chargement, erreur, vide et sélection.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/services/ServicesProviderCard', () => ({
  default: ({
    provider,
    onDetails,
  }: {
    provider: { _id: string; firstName?: string };
    onDetails: () => void;
  }) => (
    <button type="button" onClick={onDetails}>
      {provider.firstName ?? provider._id}
    </button>
  ),
}));

import ServicesProviderList from '@/components/services/ServicesProviderList';
import type { Provider } from '@/hooks/useProviders';

function provider(partial: Partial<Provider> & { _id: string }): Provider {
  return {
    email: 'p@ex.com',
    firstName: 'Awa',
    lastName: 'Diop',
    roles: ['PROVIDER'],
    status: 'ACTIVE',
    specialties: [],
    phone: '',
    address: '',
    city: 'Dakar',
    country: 'SN',
    rating: 4,
    reviewCount: 1,
    createdAt: new Date(),
    ...partial,
  };
}

describe('ServicesProviderList', () => {
  it('affiche le squelette de chargement', () => {
    const { container } = render(
      <ServicesProviderList
        providers={[]}
        loading
        error={null}
        onProviderSelect={vi.fn()}
      />,
    );
    expect(container.querySelectorAll('.animate-pulse')).toHaveLength(3);
  });

  it('affiche une erreur et propose de réessayer', () => {
    const reload = vi.fn();
    const previous = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...previous, reload },
    });

    render(
      <ServicesProviderList
        providers={[]}
        loading={false}
        error="Réseau coupé"
        onProviderSelect={vi.fn()}
      />,
    );
    expect(screen.getByText('Erreur de chargement')).toBeInTheDocument();
    expect(screen.getByText('Réseau coupé')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(reload).toHaveBeenCalled();

    Object.defineProperty(window, 'location', { configurable: true, value: previous });
  });

  it('affiche l’état vide puis la liste et propage la sélection', () => {
    const onProviderSelect = vi.fn();
    const { rerender } = render(
      <ServicesProviderList
        providers={[]}
        loading={false}
        error={null}
        onProviderSelect={onProviderSelect}
      />,
    );
    expect(screen.getByText('Aucun prestataire trouvé')).toBeInTheDocument();

    const list = [
      provider({ _id: 'p1', firstName: 'Awa' }),
      provider({ _id: 'p2', firstName: 'Moussa' }),
    ];
    rerender(
      <ServicesProviderList
        providers={list}
        loading={false}
        error={null}
        onProviderSelect={onProviderSelect}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Moussa' }));
    expect(onProviderSelect).toHaveBeenCalledWith(list[1]);
  });
});
