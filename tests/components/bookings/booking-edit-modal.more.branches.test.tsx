/**
 * Branches restantes de BookingEditModal : date string, option orpheline, service sans description.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { useServices, useServiceOptions } = vi.hoisted(() => ({
  useServices: vi.fn(),
  useServiceOptions: vi.fn(),
}));

vi.mock('@/hooks/services', () => ({ useServices, useServiceOptions }));
vi.mock('react-international-phone', () => ({
  PhoneInput: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="Téléphone" value={value} onChange={e => onChange(e.target.value)} />
  ),
}));

import BookingEditModal from '@/components/bookings/BookingEditModal';
import type { BookingEditData } from '@/hooks/bookings/useBookingEdit';

describe('BookingEditModal — branches restantes', () => {
  beforeEach(() => {
    useServices.mockReturnValue({
      services: [
        { id: 'consult', label: 'Consultation', price: 29 },
        { id: 'labo', label: 'Analyse', price: 45, description: 'Bilan' },
      ],
      loading: false,
    });
    useServiceOptions.mockReturnValue({
      options: [{ id: 'urgent', label: 'Urgence', price: 10, associatedServices: ['consult'] }],
      loading: false,
    });
  });

  it('formate une date string et conserve une option hors catalogue', () => {
    function Harness() {
      const [data, setData] = useState({
        serviceId: 'consult',
        appointmentDate: '2026-06-15T00:00:00.000Z' as unknown as Date,
        additionalOptions: [{ id: 'ghost', label: 'Hors catalogue', price: 0 }],
        serviceDescription: 'Conservée',
      } as BookingEditData);
      return (
        <BookingEditModal
          isOpen
          onClose={vi.fn()}
          onSave={vi.fn()}
          editData={data}
          setEditData={setData}
          isSaving={false}
          isValidatingPromoCode={false}
          promoCodeData={null}
          promoCodeError={null}
          onValidatePromoCode={vi.fn()}
          isPaymentCompleted={false}
        />
      );
    }

    render(<Harness />);
    expect(screen.getByLabelText('Date')).toHaveValue('2026-06-15');
    expect(screen.getByText('Hors catalogue')).toBeInTheDocument();
    expect(screen.getByText('0€')).toBeInTheDocument();
    expect(screen.getByLabelText('Description')).toHaveValue('Conservée');
  });

  it('ignore une option inconnue et un select vide', () => {
    function Harness() {
      const [data, setData] = useState({
        serviceId: 'consult',
        additionalOptions: [],
      } as BookingEditData);
      return (
        <BookingEditModal
          isOpen
          onClose={vi.fn()}
          onSave={vi.fn()}
          editData={data}
          setEditData={setData}
          isSaving={false}
          isValidatingPromoCode={false}
          promoCodeData={null}
          promoCodeError={null}
          onValidatePromoCode={vi.fn()}
          isPaymentCompleted={false}
        />
      );
    }

    render(<Harness />);
    const picker = screen.getByLabelText('Ajouter une option');
    fireEvent.change(picker, { target: { value: '' } });
    fireEvent.change(picker, { target: { value: 'inconnu' } });
    expect(screen.queryByText('Urgence')).not.toBeInTheDocument();
  });

  it('retrouve le service par libellé malgré un id incorrect et refuse un doublon', () => {
    function Harness() {
      const [data, setData] = useState({
        serviceId: 'inconnu',
        serviceLabel: 'Consultation',
      } as unknown as BookingEditData);
      return (
        <BookingEditModal
          isOpen
          onClose={vi.fn()}
          onSave={vi.fn()}
          editData={data}
          setEditData={setData}
          isSaving={false}
          isValidatingPromoCode={false}
          promoCodeData={null}
          promoCodeError={null}
          onValidatePromoCode={vi.fn()}
          isPaymentCompleted={false}
        />
      );
    }

    render(<Harness />);
    expect(screen.getByLabelText('Prix (€)')).toHaveValue(29);

    const picker = screen.getByLabelText('Ajouter une option');
    fireEvent.change(picker, { target: { value: 'urgent' } });
    fireEvent.change(picker, { target: { value: '' } });
    fireEvent.change(picker, { target: { value: 'urgent' } });
    expect(screen.getAllByText('Urgence')).toHaveLength(1);
  });

  it('affiche un prix vide si service et saisie sont à zéro', () => {
    useServices.mockReturnValue({
      services: [{ id: 'free', label: 'Gratuit', price: 0 }],
      loading: false,
    });
    useServiceOptions.mockReturnValue({ options: [], loading: false });

    function Harness() {
      const [data, setData] = useState({
        serviceId: 'free',
        servicePrice: 0,
      } as BookingEditData);
      return (
        <BookingEditModal
          isOpen
          onClose={vi.fn()}
          onSave={vi.fn()}
          editData={data}
          setEditData={setData}
          isSaving={false}
          isValidatingPromoCode={false}
          promoCodeData={null}
          promoCodeError={null}
          onValidatePromoCode={vi.fn()}
          isPaymentCompleted={false}
        />
      );
    }

    render(<Harness />);
    expect(screen.getByLabelText('Prix (€)')).toHaveValue(null);
  });

  it('change vers un service sans description et affiche une remise à zéro', () => {
    useServices.mockReturnValue({
      services: [
        { id: 'consult', label: 'Consultation', price: 29, description: 'Généraliste' },
        { id: 'labo', label: 'Analyse', price: 45 },
      ],
      loading: false,
    });

    function Harness() {
      const [data, setData] = useState({
        serviceId: 'consult',
        serviceDescription: 'Ancienne',
      } as BookingEditData);
      return (
        <BookingEditModal
          isOpen
          onClose={vi.fn()}
          onSave={vi.fn()}
          editData={data}
          setEditData={setData}
          isSaving={false}
          isValidatingPromoCode={false}
          promoCodeData={{ percentage: 5, discount: {} }}
          promoCodeError={null}
          onValidatePromoCode={vi.fn()}
          isPaymentCompleted={false}
        />
      );
    }

    render(<Harness />);
    expect(screen.getByText(/Réduction appliquée : 0.00€/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Service/), { target: { value: 'labo' } });
    expect(screen.getByLabelText('Description')).toHaveValue('');
  });
});

