/**
 * Carte prestataire du catalogue : note, lieu, disponibilités et initiales.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/image', () => ({
  default: (props: { alt?: string; src?: string }) => <img alt={props.alt ?? ''} src={props.src} />,
}));

vi.mock('@/mocks', () => ({
  getProviderRatingStats: () => ({ averageRating: 0 }),
}));

import ServicesProviderCard from '@/components/services/ServicesProviderCard';

describe('ServicesProviderCard', () => {
  it('affiche un prestataire complet et ouvre le détail', () => {
    const onDetails = vi.fn();
    render(
      <ServicesProviderCard
        provider={{
          _id: 'pr-1',
          firstName: 'Mamadou',
          lastName: 'Ba',
          company: 'Ba Santé',
          email: 'ba@example.com',
          roles: ['PROVIDER'],
          status: 'ACTIVE',
          specialties: ['Cardiologie'],
          phone: '0600000000',
          address: '12 rue de Dakar, Paris',
          city: 'Paris',
          country: 'France',
          rating: 4.2,
          reviewCount: 8,
          createdAt: new Date(2026, 0, 1),
          avatar: { image: '/avatars/ba.png', name: 'Mamadou Ba' },
          availabilities: [{ monday: [] }],
          selectedServices: ['Consultation', 'Suivi'],
        }}
        onDetails={onDetails}
      />,
    );

    expect(screen.getByText('Mamadou Ba (Ba Santé)')).toBeInTheDocument();
    expect(screen.getByText('Cardiologie')).toBeInTheDocument();
    expect(screen.getByText('4.2')).toBeInTheDocument();
    expect(screen.getByText(/Consultation/)).toBeInTheDocument();
    expect(screen.getByText('12 rue de Dakar, Paris')).toBeInTheDocument();
    expect(screen.getByText('Disponible')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Mamadou Ba' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Voir détails' }));
    expect(onDetails).toHaveBeenCalledOnce();
  });

  it('retombe sur le prénom, le nom ou un point d interrogation', () => {
    const { rerender } = render(
      <ServicesProviderCard
        provider={{
          _id: 'pr-2',
          firstName: 'léa',
          lastName: '',
          email: 'lea@example.com',
          roles: [],
          status: 'INACTIVE',
          specialties: [],
          phone: '',
          address: '',
          city: '',
          country: '',
          rating: 0,
          reviewCount: 0,
          createdAt: new Date(),
        } as never}
        onDetails={vi.fn()}
      />,
    );
    expect(screen.getByText('L')).toBeInTheDocument();
    expect(screen.getByText('Spécialité non spécifiée')).toBeInTheDocument();
    expect(screen.getByText(/Service non spécifié/)).toBeInTheDocument();
    expect(screen.queryByText('Disponible')).not.toBeInTheDocument();

    rerender(
      <ServicesProviderCard
        provider={{
          _id: 'pr-3',
          firstName: '',
          lastName: '',
          name: 'cabinet nord',
          email: 'nord@example.com',
          roles: [],
          status: 'ACTIVE',
          specialties: [],
          phone: '',
          address: '',
          city: '',
          country: '',
          rating: 0,
          reviewCount: 0,
          createdAt: new Date(),
          availabilities: [],
        } as never}
        onDetails={vi.fn()}
      />,
    );
    expect(screen.getByText('C')).toBeInTheDocument();
    expect(screen.getByText('cabinet nord')).toBeInTheDocument();

    rerender(
      <ServicesProviderCard
        provider={{
          _id: 'pr-4',
          firstName: '',
          lastName: '',
          email: 'seul@example.com',
          roles: [],
          status: 'ACTIVE',
          phone: '',
          address: '',
          city: '',
          country: '',
          rating: 0,
          reviewCount: 0,
          createdAt: new Date(),
        } as never}
        onDetails={vi.fn()}
      />,
    );
    expect(screen.getByText('?')).toBeInTheDocument();
    expect(screen.getByText('seul@example.com')).toBeInTheDocument();
  });
});
