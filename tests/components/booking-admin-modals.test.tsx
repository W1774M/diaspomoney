/**
 * Modales admin d'une réservation : édition (client, bénéficiaire, service,
 * options, rendez-vous, code promo) et attribution d'un prestataire.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { useServices, useServiceOptions } = vi.hoisted(() => ({
  useServices: vi.fn(),
  useServiceOptions: vi.fn(),
}));

vi.mock('@/hooks/services', () => ({ useServices, useServiceOptions }));
vi.mock('react-international-phone', () => ({
  PhoneInput: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="Téléphone" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import AssignProviderModal from '@/components/bookings/AssignProviderModal';
import BookingEditModal from '@/components/bookings/BookingEditModal';
import type { BookingEditData } from '@/hooks/bookings/useBookingEdit';
import { useSimpleStore } from '@/store/simple-store';

const fetchMock = vi.mocked(global.fetch);
const messages = () => (useSimpleStore.getState().notifications as Array<{ type: string; message: string }>).map((n) => `${n.type}:${n.message}`);

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

const SERVICES = [
  { id: 'consult', label: 'Consultation', price: 29, description: 'Généraliste' },
  { id: 'labo', label: 'Analyse', price: 45 },
];
const OPTIONS = [
  { id: 'urgent', label: 'Urgence', price: 10, description: 'Sous 24 h', associatedServices: ['consult'] },
  { id: 'domicile', label: 'À domicile', price: 15, associatedServices: [] },
  { id: 'scanner', label: 'Scanner', price: 80, associatedServices: ['labo'] },
];

describe('BookingEditModal', () => {
  let latest: BookingEditData;

  function Harness({
    initial,
    onSave = vi.fn().mockResolvedValue(undefined),
    onClose = vi.fn(),
    onValidatePromoCode = vi.fn().mockResolvedValue(undefined),
    ...rest
  }: Partial<React.ComponentProps<typeof BookingEditModal>> & { initial: Partial<BookingEditData> }) {
    const [data, setData] = useState(initial as BookingEditData);
    latest = data;
    return (
      <BookingEditModal
        isOpen
        onClose={onClose}
        onSave={onSave}
        editData={data}
        setEditData={setData}
        isSaving={false}
        isValidatingPromoCode={false}
        promoCodeData={null}
        promoCodeError={null}
        onValidatePromoCode={onValidatePromoCode}
        isPaymentCompleted={false}
        {...rest}
      />
    );
  }

  beforeEach(() => {
    useServices.mockReturnValue({ services: SERVICES, loading: false });
    useServiceOptions.mockReturnValue({ options: OPTIONS, loading: false });
    document.body.style.overflow = '';
  });

  it('ne rend rien fermée', () => {
    const { container } = render(
      <BookingEditModal
        isOpen={false}
        onClose={vi.fn()}
        onSave={vi.fn()}
        editData={{} as BookingEditData}
        setEditData={vi.fn()}
        isSaving={false}
        isValidatingPromoCode={false}
        promoCodeData={null}
        promoCodeError={null}
        onValidatePromoCode={vi.fn()}
        isPaymentCompleted={false}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('modifie client, bénéficiaire et rendez-vous', () => {
    render(<Harness initial={{ clientFirstName: 'Awa', appointmentDate: '2026-12-24T00:00:00.000Z' as never }} />);
    expect(document.body.style.overflow).toBe('hidden');
    expect(screen.getByLabelText('Date')).toHaveValue('2026-12-24');

    fireEvent.change(document.getElementById('booking-edit-modal-client-first-name')!, { target: { value: 'Aïcha' } });
    fireEvent.change(document.getElementById('booking-edit-modal-client-last-name')!, { target: { value: 'Diop' } });
    fireEvent.change(document.getElementById('booking-edit-modal-client-email')!, { target: { value: 'a@ex.com' } });
    fireEvent.change(document.getElementById('booking-edit-modal-beneficiary-first-name')!, { target: { value: 'Moussa' } });
    fireEvent.change(document.getElementById('booking-edit-modal-beneficiary-last-name')!, { target: { value: 'Ndiaye' } });
    fireEvent.change(document.getElementById('booking-edit-modal-beneficiary-email')!, { target: { value: 'm@ex.com' } });
    const [clientPhone, beneficiaryPhone] = screen.getAllByLabelText('Téléphone');
    fireEvent.change(clientPhone!, { target: { value: '+33600000000' } });
    fireEvent.change(beneficiaryPhone!, { target: { value: '+237600000000' } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-31' } });
    fireEvent.change(screen.getByLabelText('Heure'), { target: { value: '10:30' } });

    expect(latest).toMatchObject({
      clientFirstName: 'Aïcha',
      clientLastName: 'Diop',
      clientEmail: 'a@ex.com',
      clientPhone: '+33600000000',
      beneficiaryFirstName: 'Moussa',
      beneficiaryLastName: 'Ndiaye',
      beneficiaryEmail: 'm@ex.com',
      beneficiaryPhone: '+237600000000',
      timeslot: '10:30',
    });
    expect(latest.appointmentDate).toEqual(new Date('2026-12-31'));

    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '' } });
    expect(latest.appointmentDate).toBeNull();
  });

  it('sans service : invite à en choisir un, puis applique prix et description', () => {
    render(<Harness initial={{}} />);
    expect(screen.getByText(/Veuillez d'abord sélectionner un service/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Service/), { target: { value: 'consult' } });
    expect(latest).toMatchObject({ serviceId: 'consult', serviceLabel: 'Consultation', servicePrice: 29, serviceDescription: 'Généraliste', additionalOptions: [] });
    expect(screen.getByLabelText('Prix (€)')).toHaveValue(29);
    expect(screen.getByLabelText('Description')).toHaveValue('Généraliste');

    fireEvent.change(screen.getByLabelText(/Service/), { target: { value: 'inconnu' } });
    expect(latest.serviceId).toBe('consult');
  });

  it('retrouve le service par libellé et garde la description existante', () => {
    render(<Harness initial={{ serviceLabel: 'Analyse', serviceDescription: 'Bilan sanguin' }} />);
    expect(latest).toMatchObject({ serviceId: 'labo', servicePrice: 45, serviceDescription: 'Bilan sanguin' });
  });

  it('ajoute et retire des options compatibles avec le service', () => {
    render(<Harness initial={{ serviceId: 'consult', additionalOptions: [] }} />);
    const picker = screen.getByLabelText('Ajouter une option');
    expect(screen.queryByRole('option', { name: /Scanner/ })).not.toBeInTheDocument();

    fireEvent.change(picker, { target: { value: 'urgent' } });
    expect(screen.getByText('Sous 24 h')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Ajouter une autre option...' })).toBeInTheDocument();

    fireEvent.change(picker, { target: { value: 'domicile' } });
    expect(latest.additionalOptions).toEqual([
      { id: 'urgent', label: 'Urgence', price: 10 },
      { id: 'domicile', label: 'À domicile', price: 15 },
    ]);
    expect(screen.getByText('Toutes les options disponibles ont été ajoutées')).toBeInTheDocument();

    fireEvent.click(screen.getAllByTitle('Supprimer cette option')[0]!);
    expect(latest.additionalOptions).toEqual([{ id: 'domicile', label: 'À domicile', price: 15 }]);
  });

  it('affiche les chargements et l’absence d’option', () => {
    useServices.mockReturnValue({ services: [], loading: true });
    const { unmount } = render(<Harness initial={{}} />);
    expect(screen.getByText('Chargement des services...')).toBeInTheDocument();
    unmount();

    useServices.mockReturnValue({ services: SERVICES, loading: false });
    useServiceOptions.mockReturnValue({ options: [], loading: true });
    const second = render(<Harness initial={{ serviceId: 'labo' }} />);
    expect(screen.getByText('Chargement des options...')).toBeInTheDocument();
    second.unmount();

    useServiceOptions.mockReturnValue({ options: [], loading: false });
    render(<Harness initial={{ serviceId: 'labo' }} />);
    expect(screen.getByText('Aucune option supplémentaire disponible pour ce service')).toBeInTheDocument();
  });

  it('valide le code promo saisi et affiche le résultat', () => {
    const onValidatePromoCode = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(<Harness initial={{}} onValidatePromoCode={onValidatePromoCode} />);
    const input = screen.getByPlaceholderText('Entrez un code promotionnel');
    fireEvent.change(input, { target: { value: '   ' } });
    expect(onValidatePromoCode).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: 'NOEL' } });
    expect(onValidatePromoCode).toHaveBeenCalledWith('NOEL');

    rerender(
      <Harness
        initial={{}}
        isValidatingPromoCode
        promoCodeData={{ percentage: 10, discount: { amount: 2.9 } }}
        promoCodeError="Code expiré"
      />,
    );
    expect(screen.getByText('Code valide : 10% de réduction')).toBeInTheDocument();
    expect(screen.getByText('Réduction appliquée : 2.90€')).toBeInTheDocument();
    expect(screen.getByText('Code expiré')).toBeInTheDocument();
  });

  it('paiement effectué : code promo verrouillé', () => {
    render(<Harness initial={{}} isPaymentCompleted />);
    expect(screen.queryByPlaceholderText('Entrez un code promotionnel')).not.toBeInTheDocument();
    expect(screen.getByText(/Le paiement a déjà été effectué/)).toBeInTheDocument();
  });

  it('enregistre, ferme par Échap, le fond ou les boutons, sauf pendant l’enregistrement', () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    const { rerender, container } = render(<Harness initial={{}} onSave={onSave} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(onSave).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.keyDown(document, { key: 'Enter' });
    fireEvent.click(container.firstChild as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(onClose).toHaveBeenCalledTimes(4);

    rerender(<Harness initial={{}} onSave={onSave} onClose={onClose} isSaving />);
    expect(screen.getByText('Enregistrement...')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(container.firstChild as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(4);
  });
});

describe('AssignProviderModal', () => {
  const PROVIDERS = [
    { id: 'p1', name: 'Clinique Yosam', email: 'yosam@ex.com' },
    { id: 'p2', name: 'Docteur Ebah', email: 'ebah@ex.com' },
  ];

  beforeEach(() => {
    fetchMock.mockReset();
    useSimpleStore.setState({ notifications: [] });
  });

  it('ne rend rien fermée', () => {
    const { container } = render(<AssignProviderModal isOpen={false} onClose={vi.fn()} bookingId="b1" />);
    expect(container).toBeEmptyDOMElement();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('charge les prestataires page par page, filtre et attribue', async () => {
    const firstPage = Array.from({ length: 100 }, (_, i) => ({ id: `x${i}`, name: `Autre ${i}`, email: `x${i}@ex.com` }));
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { success: true, data: firstPage }))
      .mockResolvedValueOnce(jsonResponse(200, { success: true, data: PROVIDERS }))
      .mockResolvedValueOnce(jsonResponse(200, { success: true }));
    const onAssigned = vi.fn();
    const onClose = vi.fn();
    render(<AssignProviderModal isOpen onClose={onClose} bookingId="b 1" onAssigned={onAssigned} />);

    expect(screen.getByRole('button', { name: 'Attribuer' })).toBeDisabled();
    await screen.findByRole('option', { name: 'Clinique Yosam — yosam@ex.com' });
    expect(fetchMock).toHaveBeenCalledWith('/api/providers?limit=100&offset=100&status=ALL', { method: 'GET' });

    fireEvent.change(screen.getByLabelText('Rechercher'), { target: { value: 'EBAH' } });
    expect(screen.getAllByRole('option')).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('Prestataire'), { target: { value: 'p2' } });
    fireEvent.click(screen.getByLabelText('Informations de paiement'));
    fireEvent.click(screen.getByLabelText('Informations client'));
    fireEvent.click(screen.getByRole('button', { name: 'Attribuer' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[2]!;
    expect(url).toBe('/api/bookings/b%201/assign-provider');
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      mode: 'registered',
      providerId: 'p2',
      sharedElements: {
        clientInfo: false,
        beneficiaryInfo: true,
        serviceDetails: true,
        paymentInfo: true,
        appointmentInfo: true,
        additionalOptions: true,
      },
    });
    expect(onAssigned).toHaveBeenCalled();
    expect(messages()).toEqual(['success:Prestataire attribué avec succès']);
  });

  it('erreur de chargement : liste vide, sans notification si l’API répond en erreur', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { success: false }));
    render(<AssignProviderModal isOpen onClose={vi.fn()} bookingId="b1" />);
    await waitFor(() => expect(screen.getByLabelText('Prestataire')).not.toBeDisabled());
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(messages()).toEqual([]);
  });

  it('panne réseau au chargement : notification d’erreur', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    render(<AssignProviderModal isOpen onClose={vi.fn()} bookingId="b1" />);
    await waitFor(() => expect(messages()).toEqual(['error:Erreur lors du chargement des prestataires']));
  });

  it('prestataire externe : email requis, nom optionnel, sans email', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true, data: [] }));
    render(<AssignProviderModal isOpen onClose={vi.fn()} bookingId="b1" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByLabelText('Prestataire non enregistré (email)'));
    const email = screen.getByLabelText('Email du prestataire');
    fireEvent.change(email, { target: { value: 'pas-un-email' } });
    expect(screen.getByRole('button', { name: 'Attribuer' })).toBeDisabled();
    fireEvent.change(email, { target: { value: ' doc@ex.com ' } });
    fireEvent.click(screen.getByLabelText('Envoyer les détails de la réservation par email'));

    fetchMock.mockResolvedValueOnce(jsonResponse(400, { success: false, error: 'Email déjà utilisé' }));
    fireEvent.click(screen.getByRole('button', { name: 'Attribuer' }));
    await waitFor(() => expect(messages()).toEqual(['error:Email déjà utilisé']));
    expect(JSON.parse((fetchMock.mock.calls[1]![1] as RequestInit).body as string)).toMatchObject({
      mode: 'external',
      providerEmail: 'doc@ex.com',
      sendEmail: false,
    });

    fireEvent.change(screen.getByLabelText('Nom (optionnel)'), { target: { value: ' Dr Ebah ' } });
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => { throw new Error('vide'); } } as unknown as Response);
    fireEvent.click(screen.getByRole('button', { name: 'Attribuer' }));
    await waitFor(() => expect(messages()).toContain('error:Erreur lors de l’attribution'));
    expect(JSON.parse((fetchMock.mock.calls[2]![1] as RequestInit).body as string)).toMatchObject({ providerName: 'Dr Ebah' });
  });

  it('prestataire déjà attribué par email : retrait possible', async () => {
    const onAssigned = vi.fn();
    const onClose = vi.fn();
    render(
      <AssignProviderModal isOpen onClose={onClose} bookingId="b1" currentAssignedProviderEmail="doc@ex.com" onAssigned={onAssigned} />,
    );
    expect(screen.getByLabelText('Prestataire non enregistré (email)')).toBeChecked();
    expect(screen.getByLabelText('Email du prestataire')).toHaveValue('doc@ex.com');
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(jsonResponse(500, { success: false }));
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le prestataire' }));
    await waitFor(() => expect(messages()).toEqual(['error:Erreur lors de la suppression du prestataire']));

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le prestataire' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenLastCalledWith('/api/bookings/b1/assign-provider', expect.objectContaining({ method: 'DELETE' }));
    expect(onAssigned).toHaveBeenCalled();
    expect(messages()).toContain('success:Prestataire retiré avec succès');
  });

  it('à chaque ouverture, repart du prestataire actuel sans charger la liste inutilement', async () => {
    const props = { onClose: vi.fn(), bookingId: 'b1' };
    const { rerender } = render(<AssignProviderModal {...props} isOpen={false} currentAssignedProviderEmail="doc@ex.com" />);
    rerender(<AssignProviderModal {...props} isOpen currentAssignedProviderEmail="doc@ex.com" />);
    expect(screen.getByLabelText('Prestataire non enregistré (email)')).toBeChecked();
    fireEvent.change(screen.getByLabelText('Nom (optionnel)'), { target: { value: 'Brouillon' } });

    rerender(<AssignProviderModal {...props} isOpen={false} currentAssignedProviderEmail="doc@ex.com" />);
    rerender(<AssignProviderModal {...props} isOpen currentAssignedProviderEmail="doc@ex.com" />);
    expect(screen.getByLabelText('Nom (optionnel)')).toHaveValue('');
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true, data: PROVIDERS }));
    rerender(<AssignProviderModal {...props} isOpen={false} currentProviderId="p2" />);
    rerender(<AssignProviderModal {...props} isOpen currentProviderId="p2" />);
    expect(screen.getByLabelText('Prestataire enregistré')).toBeChecked();
    await screen.findByRole('option', { name: 'Docteur Ebah — ebah@ex.com' });
    expect(screen.getByLabelText('Prestataire')).toHaveValue('p2');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('erreur non standard au retrait, fermeture par le fond et les boutons', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true, data: PROVIDERS }));
    const onClose = vi.fn();
    const { container } = render(<AssignProviderModal isOpen onClose={onClose} bookingId="b1" currentProviderId="p1" />);
    await screen.findByRole('option', { name: 'Clinique Yosam — yosam@ex.com' });
    expect(screen.getByLabelText('Prestataire')).toHaveValue('p1');

    fetchMock.mockRejectedValueOnce('boom');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Retirer le prestataire' }));
    });
    await waitFor(() => expect(messages()).toEqual(['error:Erreur inconnue']));

    fireEvent.click(container.firstChild as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
