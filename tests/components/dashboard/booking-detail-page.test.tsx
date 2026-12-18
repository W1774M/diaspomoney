/**
 * Détail d'une réservation : chargement, statuts, dialogues et actions.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const log = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
}));
const notify = vi.hoisted(() => ({
  addSuccess: vi.fn(),
  addError: vi.fn(),
  addWarning: vi.fn(),
  addInfo: vi.fn(),
}));
const nav = vi.hoisted(() => {
  const params = { id: 'bk1' };
  const searchParams = { get: (_key: string) => null as string | null };
  return { params, searchParams, nullParams: false };
});
const pagination = vi.hoisted(() => ({
  getBookingsUrl: () => '/dashboard/bookings?p=2',
}));
const state = vi.hoisted(() => ({
  booking: null as Record<string, unknown> | null,
  loading: false,
  error: null as string | null,
  isUpdatingStatus: false,
  updateStatus: vi.fn(() => Promise.resolve(true)),
  refetch: vi.fn(() => Promise.resolve()),
  deleteLoading: false,
  deleteBooking: vi.fn(),
  isUpdating: false,
  deleteLoadingFromActions: false,
  generatingInvoice: false,
  showTakeChargeDialog: false,
  showDeleteDialog: false,
  setShowTakeChargeDialog: vi.fn(),
  setShowDeleteDialog: vi.fn(),
  handleTakeChargeClick: vi.fn(),
  handleTakeCharge: vi.fn(),
  handleDeleteBookingClick: vi.fn(),
  handleDeleteBooking: vi.fn(),
  handleGenerateInvoice: vi.fn(),
  validatingStep: null as number | null,
  showStepDialog: false,
  stepToValidate: null as number | null,
  setShowStepDialog: vi.fn(),
  setStepToValidate: vi.fn(),
  handleValidateStepClick: vi.fn(),
  handleValidateStep: vi.fn(),
  onResend: null as null | (() => Promise<void>),
  generatingPaymentLink: false,
  generatePaymentLink: vi.fn(),
  isEditing: false,
  openEditModal: vi.fn(),
  closeEditModal: vi.fn(),
  saveBooking: vi.fn(),
  resend: vi.fn((_bookingId: string) => Promise.resolve()),
  viewed: 'ok' as 'ok' | '404' | '500' | 'badjson' | 'reject',
  feedback: 'ok' as 'ok' | 'fail' | 'empty' | 'error' | 'string',
  summary: 'ok' as 'ok' | 'fail' | 'empty' | 'error' | 'string',
}));

vi.mock('next/navigation', () => ({
  useParams: () => (nav.nullParams ? null : nav.params),
  useSearchParams: () => nav.searchParams,
  usePathname: () => '/dashboard/bookings/bk1',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));
vi.mock('@/lib/logger', () => ({ logger: log }));
vi.mock('@/components/ui/Notification', () => ({ useNotificationManager: () => notify }));
vi.mock('@/components/auth', () => ({
  AuthorizedRoute: ({ children }: { children: ReactNode }) => <>{children}</>,
  AuthorizedContent: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('@/contexts/BookingsPaginationContext', () => ({
  BookingsPaginationProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useBookingsPagination: () => pagination,
}));
vi.mock('@/hooks/bookings', () => ({
  useBooking: () => ({
    booking: state.booking,
    loading: state.loading,
    error: state.error,
    updateStatus: state.updateStatus,
    refetch: state.refetch,
    isUpdating: state.isUpdatingStatus,
  }),
}));
vi.mock('@/hooks/bookings/useBookingDelete', () => ({
  useBookingDelete: () => ({ deleteBooking: state.deleteBooking, loading: state.deleteLoading }),
}));
vi.mock('@/hooks/bookings/useBookingProgress', () => ({
  useBookingProgress: () => ({ current: 2 }),
}));
vi.mock('@/hooks/bookings/useBookingActions', () => ({
  useBookingActions: () => ({
    isUpdating: state.isUpdating,
    deleteLoading: state.deleteLoadingFromActions,
    generatingInvoice: state.generatingInvoice,
    showTakeChargeDialog: state.showTakeChargeDialog,
    showDeleteDialog: state.showDeleteDialog,
    setShowTakeChargeDialog: state.setShowTakeChargeDialog,
    setShowDeleteDialog: state.setShowDeleteDialog,
    handleTakeChargeClick: state.handleTakeChargeClick,
    handleTakeCharge: state.handleTakeCharge,
    handleDeleteBookingClick: state.handleDeleteBookingClick,
    handleDeleteBooking: state.handleDeleteBooking,
    handleGenerateInvoice: state.handleGenerateInvoice,
  }),
}));
vi.mock('@/hooks/bookings/useBookingStepValidation', () => ({
  useBookingStepValidation: (opts: { onResendPaymentLink: () => Promise<void> }) => {
    state.onResend = opts.onResendPaymentLink;
    return {
      validatingStep: state.validatingStep,
      showValidateStepDialog: state.showStepDialog,
      stepToValidate: state.stepToValidate,
      setShowValidateStepDialog: state.setShowStepDialog,
      setStepToValidate: state.setStepToValidate,
      handleValidateStepClick: state.handleValidateStepClick,
      handleValidateStep: state.handleValidateStep,
    };
  },
}));
vi.mock('@/hooks/bookings/useBookingResendPaymentLink', () => ({
  resendPaymentLink: (bookingId: string) => state.resend(bookingId),
}));
vi.mock('@/hooks/bookings/useBookingGeneratePaymentLink', () => ({
  useBookingGeneratePaymentLink: () => ({
    generatingPaymentLink: state.generatingPaymentLink,
    generatePaymentLink: state.generatePaymentLink,
  }),
}));
vi.mock('@/hooks/bookings/useBookingEdit', () => ({
  useBookingEdit: () => ({
    isEditing: state.isEditing,
    isSaving: false,
    isValidatingPromoCode: false,
    promoCodeData: null,
    promoCodeError: null,
    editData: {},
    setEditData: vi.fn(),
    isPaymentCompleted: false,
    openEditModal: state.openEditModal,
    closeEditModal: state.closeEditModal,
    saveBooking: state.saveBooking,
    validatePromotionCode: vi.fn(),
  }),
}));
vi.mock('@/components/bookings/BookingNavigation', () => ({
  default: ({ currentBookingId }: { currentBookingId: string }) => <div>navigation {currentBookingId}</div>,
}));
vi.mock('@/components/bookings/BookingServiceInfo', () => ({
  default: () => <div>service-info</div>,
}));
vi.mock('@/components/bookings/BookingProgressSection', () => ({
  default: () => <div>progression</div>,
}));
vi.mock('@/components/bookings/BookingClientInfo', () => ({ default: () => <div>client-info</div> }));
vi.mock('@/components/bookings/BookingBeneficiaryInfo', () => ({ default: () => <div>beneficiaire</div> }));
vi.mock('@/components/bookings/BookingAppointmentInfo', () => ({
  default: ({ appointmentDate }: { appointmentDate: Date | null }) => (
    <div>rdv {appointmentDate ? appointmentDate.toISOString() : 'sans-rdv'}</div>
  ),
}));
vi.mock('@/components/bookings/BookingPaymentInfo', () => ({ default: () => <div>paiement</div> }));
vi.mock('@/components/bookings/BookingAdditionalOptions', () => ({ default: () => <div>options</div> }));
vi.mock('@/components/bookings/BookingInfoSidebar', () => ({
  default: ({ formattedReservationNumber }: { formattedReservationNumber: string }) => (
    <div>sidebar {formattedReservationNumber}</div>
  ),
}));
vi.mock('@/components/bookings/BookingActions', () => ({
  default: (props: {
    onDownloadSummary: () => void;
    onGenerateInvoice: () => void;
    onTakeCharge: () => void;
    onDelete: () => void;
    onEdit: () => void;
    onAssignProvider: () => void;
    onMarkAsFinished: () => void;
    onRequestFeedback: () => void;
    onValidateStep: (step: number) => void;
    onGeneratePaymentLink: () => void;
    isProgressComplete: boolean;
    deleteLoading: boolean;
    generatingInvoice: boolean;
    requestingFeedback: boolean;
    generatingPaymentLink: boolean;
  }) => (
    <div>
      <button type="button" onClick={props.onDownloadSummary}>Télécharger le résumé</button>
      <button type="button" onClick={props.onGenerateInvoice}>Générer la facture</button>
      <button type="button" onClick={props.onTakeCharge}>Prendre en charge</button>
      <button type="button" onClick={props.onDelete}>Supprimer</button>
      <button type="button" onClick={props.onEdit}>Modifier la réservation</button>
      <button type="button" onClick={props.onAssignProvider}>Attribuer</button>
      <button type="button" onClick={props.onMarkAsFinished}>Marquer terminé</button>
      <button type="button" onClick={() => props.onRequestFeedback()}>Demander un avis</button>
      <button type="button" onClick={() => props.onValidateStep(3)}>Valider l'étape</button>
      <button type="button" onClick={props.onGeneratePaymentLink}>Lien de paiement</button>
      <span>progression {String(props.isProgressComplete)}</span>
      <span>suppression {String(props.deleteLoading)}</span>
      <span>facture {String(props.generatingInvoice)}</span>
      <span>avis {String(props.requestingFeedback)}</span>
      <span>lien {String(props.generatingPaymentLink)}</span>
    </div>
  ),
}));
vi.mock('@/components/bookings/BookingEditModal', () => ({
  default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div>édition ouverte</div> : null),
}));
vi.mock('@/components/bookings/AssignProviderModal', () => ({
  default: (props: {
    isOpen: boolean;
    currentProviderId: string;
    currentAssignedProviderEmail?: string;
    onClose: () => void;
    onAssigned: () => void;
  }) =>
    props.isOpen ? (
      <div>
        <span>prestataire {props.currentProviderId}</span>
        <span>email {props.currentAssignedProviderEmail || 'sans-email'}</span>
        <button type="button" onClick={props.onClose}>Fermer attribution</button>
        <button type="button" onClick={() => props.onAssigned()}>Valider attribution</button>
      </div>
    ) : null,
}));
vi.mock('@/components/bookings/DownloadSummaryModal', () => ({
  default: (props: {
    isOpen: boolean;
    onClose: () => void;
    onDownload: (elements: string[]) => void;
  }) =>
    props.isOpen ? (
      <div>
        <button type="button" onClick={props.onClose}>Fermer le résumé</button>
        <button type="button" onClick={() => props.onDownload(['client', 'paiement'])}>
          Confirmer le téléchargement
        </button>
      </div>
    ) : null,
}));
vi.mock('@/components/ui/ConfirmDialog', () => ({
  default: (props: {
    isOpen: boolean;
    title: string;
    message: string;
    onClose: () => void;
    onConfirm: () => void;
    isLoading?: boolean;
  }) =>
    props.isOpen ? (
      <div>
        <h2>{props.title}</h2>
        <p>{props.message}</p>
        <button type="button" onClick={props.onClose}>Fermer {props.title}</button>
        <button type="button" onClick={() => { void props.onConfirm(); }}>Confirmer {props.title}</button>
        <span>{props.isLoading ? 'dialogue-occupé' : 'dialogue-prêt'}</span>
      </div>
    ) : null,
}));

import BookingDetailPage from '../../../app/dashboard/bookings/[id]/page';

const providerId = '507f1f77bcf86cd799439011';

function booking(extra: Record<string, unknown> = {}) {
  return {
    id: 'bk1',
    status: 'CONFIRMED',
    reservationNumber: 'RES-9',
    createdAt: '2024-05-01T10:30:00.000Z',
    appointmentDate: '2024-06-01T09:00:00.000Z',
    providerId,
    metadata: {
      assignedProviderType: 'EXTERNAL',
      assignedProviderEmail: 'ext@clinic.test',
      paymentStatus: 'confirmed',
    },
    ...extra,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  nav.nullParams = false;
  nav.params.id = 'bk1';
  state.booking = booking();
  state.loading = false;
  state.error = null;
  state.isUpdatingStatus = false;
  state.deleteLoading = false;
  state.deleteLoadingFromActions = false;
  state.isUpdating = false;
  state.generatingInvoice = false;
  state.showTakeChargeDialog = false;
  state.showDeleteDialog = false;
  state.validatingStep = null;
  state.showStepDialog = false;
  state.stepToValidate = null;
  state.generatingPaymentLink = false;
  state.isEditing = false;
  state.viewed = 'ok';
  state.feedback = 'ok';
  state.summary = 'ok';
  state.updateStatus.mockImplementation(() => Promise.resolve(true));
  state.refetch.mockImplementation(() => Promise.resolve());
  state.resend.mockImplementation(() => Promise.resolve());
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:resume');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.mocked(fetch).mockReset();
  vi.mocked(fetch).mockImplementation(async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    if (url.includes('mark-viewed')) {
      if (state.viewed === 'reject') throw new Error('réseau');
      if (state.viewed === '404') {
        return { ok: false, status: 404, json: async () => ({ error: 'absent' }) } as unknown as Response;
      }
      if (state.viewed === 'badjson') {
        return { ok: false, status: 500, json: async () => { throw new Error('parse'); } } as unknown as Response;
      }
      if (state.viewed === '500') {
        return { ok: false, status: 500, json: async () => ({ error: 'boom' }) } as unknown as Response;
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) } as unknown as Response;
    }
    if (url.includes('request-feedback')) {
      if (state.feedback === 'error') throw new Error('mail');
      if (state.feedback === 'string') throw 'panne';
      if (state.feedback === 'fail') return { ok: false, json: async () => ({ error: 'refus' }) } as unknown as Response;
      if (state.feedback === 'empty') return { ok: false, json: async () => ({}) } as unknown as Response;
      return { ok: true, json: async () => ({ ok: true }) } as unknown as Response;
    }
    if (url.includes('download-summary')) {
      if (state.summary === 'error') throw new Error('pdf cassé');
      if (state.summary === 'string') throw 'boom';
      if (state.summary === 'fail') return { ok: false, json: async () => ({ error: 'pdf' }) } as unknown as Response;
      if (state.summary === 'empty') return { ok: false, json: async () => ({}) } as unknown as Response;
      return {
        ok: true,
        blob: async () => new Blob(['%PDF']),
        json: async () => ({}),
      } as unknown as Response;
    }
    return { ok: true, json: async () => ({}) } as unknown as Response;
  });
});

const renderPage = () => render(<BookingDetailPage />);

describe("Détail d'une réservation", () => {
  it('affiche le chargement, une erreur ou une réservation absente', () => {
    state.loading = true;
    state.error = 'ignorée';
    state.booking = null;
    const loading = renderPage();
    expect(screen.getByText('Chargement de la réservation...')).toBeInTheDocument();
    loading.unmount();

    state.loading = false;
    state.error = 'Accès refusé';
    const failed = renderPage();
    expect(screen.getByText('Accès refusé')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Retour aux réservations/ })).toHaveAttribute(
      'href',
      '/dashboard/bookings?p=2',
    );
    failed.unmount();

    state.error = null;
    renderPage();
    expect(screen.getByText('Réservation non trouvée')).toBeInTheDocument();
  });

  it('affiche la fiche, les statuts et marque la réservation comme vue', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Réservation RES-9' })).toBeInTheDocument();
    expect(screen.getByText('Confirmée')).toBeInTheDocument();
    expect(screen.getByText('navigation bk1')).toBeInTheDocument();
    expect(screen.getByText('service-info')).toBeInTheDocument();
    expect(screen.getByText('progression')).toBeInTheDocument();
    expect(screen.getByText('rdv 2024-06-01T09:00:00.000Z')).toBeInTheDocument();
    expect(screen.getByText('sidebar RES-9')).toBeInTheDocument();
    expect(screen.getByText('progression true')).toBeInTheDocument();
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith('/api/bookings/bk1/mark-viewed', { method: 'POST' }),
    );

    const statuses: Array<[string, string]> = [
      ['DRAFT', 'Brouillon'],
      ['PENDING', 'En attente'],
      ['FINISHED', 'Terminée'],
      ['CANCELLED', 'Annulée'],
      ['AUTRE', 'AUTRE'],
    ];
    for (const [status, label] of statuses) {
      state.booking = booking({ status });
      renderPage();
      expect(await screen.findByText(label)).toBeInTheDocument();
    }
  });

  it('journalise un échec, une absence ou une erreur réseau au marquage vu', async () => {
    state.viewed = '404';
    const missing = renderPage();
    await waitFor(() => expect(log.debug).toHaveBeenCalled());
    expect(log.warn).not.toHaveBeenCalled();
    missing.unmount();

    state.viewed = '500';
    const failed = renderPage();
    await waitFor(() => expect(log.warn).toHaveBeenCalled());
    failed.unmount();

    state.viewed = 'badjson';
    const broken = renderPage();
    await waitFor(() => expect(log.warn).toHaveBeenCalled());
    broken.unmount();

    state.viewed = 'reject';
    renderPage();
    await waitFor(() => expect(log.error).toHaveBeenCalled());
  });

  it('ignore le marquage sans identifiant et couvre les prestataires', async () => {
    nav.params.id = '';
    const blank = renderPage();
    await act(async () => {
      await Promise.resolve();
    });
    expect(fetch).not.toHaveBeenCalled();
    blank.unmount();

    nav.nullParams = true;
    nav.params.id = 'bk1';
    const missing = renderPage();
    await act(async () => {
      await Promise.resolve();
    });
    expect(fetch).not.toHaveBeenCalled();
    missing.unmount();

    nav.nullParams = false;
    state.booking = booking({
      createdAt: undefined,
      appointmentDate: undefined,
      reservationNumber: '   ',
      providerId: 'admin-draft',
      metadata: undefined,
    });
    const sparse = renderPage();
    expect(await screen.findByText('rdv sans-rdv')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Réservation RES-/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Attribuer' }));
    expect(screen.getByText('prestataire')).toBeInTheDocument();
    expect(screen.getByText('email sans-email')).toBeInTheDocument();
    sparse.unmount();

    state.booking = booking({
      metadata: { assignedProviderType: 'EXTERNAL' },
      providerId: 'consultation-medical',
    });
    const partial = renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Attribuer' }));
    expect(screen.getByText('email sans-email')).toBeInTheDocument();
    partial.unmount();

    state.booking = booking({ metadata: { assignedProviderType: 'INTERNAL' } });
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Attribuer' }));
    expect(screen.getByText(`prestataire ${providerId}`)).toBeInTheDocument();
    expect(screen.getByText('email sans-email')).toBeInTheDocument();
  });

  it("attribue un prestataire externe et ouvre l'édition", async () => {
    state.isEditing = true;
    state.generatingInvoice = true;
    state.generatingPaymentLink = true;
    state.deleteLoading = false;
    state.deleteLoadingFromActions = true;
    renderPage();
    expect(await screen.findByText('édition ouverte')).toBeInTheDocument();
    expect(screen.getByText('facture true')).toBeInTheDocument();
    expect(screen.getByText('lien true')).toBeInTheDocument();
    expect(screen.getByText('suppression true')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Modifier la réservation' }));
    fireEvent.click(screen.getByRole('button', { name: 'Générer la facture' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lien de paiement' }));
    fireEvent.click(screen.getByRole('button', { name: 'Prendre en charge' }));
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    fireEvent.click(screen.getByRole('button', { name: "Valider l'étape" }));
    expect(state.openEditModal).toHaveBeenCalled();
    expect(state.handleGenerateInvoice).toHaveBeenCalled();
    expect(state.generatePaymentLink).toHaveBeenCalled();
    expect(state.handleTakeChargeClick).toHaveBeenCalled();
    expect(state.handleDeleteBookingClick).toHaveBeenCalled();
    expect(state.handleValidateStepClick).toHaveBeenCalledWith(3);
    await state.onResend?.();
    expect(state.resend).toHaveBeenCalledWith('bk1');

    fireEvent.click(screen.getByRole('button', { name: 'Attribuer' }));
    expect(screen.getByText(`prestataire ${providerId}`)).toBeInTheDocument();
    expect(screen.getByText('email ext@clinic.test')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Valider attribution' }));
    await waitFor(() => expect(state.refetch).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Fermer attribution' }));
    expect(screen.queryByText('email ext@clinic.test')).not.toBeInTheDocument();
  });

  it('affiche les confirmations de prise en charge, suppression et étape', () => {
    state.showTakeChargeDialog = true;
    state.isUpdating = true;
    const take = renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer Prendre en charge la commande' }));
    expect(state.setShowTakeChargeDialog).not.toHaveBeenCalled();
    state.isUpdating = false;
    take.rerender(<BookingDetailPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Fermer Prendre en charge la commande' }));
    expect(state.setShowTakeChargeDialog).toHaveBeenCalledWith(false);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer Prendre en charge la commande' }));
    expect(state.handleTakeCharge).toHaveBeenCalled();
    take.unmount();

    state.showTakeChargeDialog = false;
    state.showDeleteDialog = true;
    state.deleteLoading = true;
    state.deleteLoadingFromActions = false;
    const remove = renderPage();
    expect(screen.getByText('suppression true')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer Supprimer la réservation' }));
    expect(state.handleDeleteBooking).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer Supprimer la réservation' }));
    expect(state.setShowDeleteDialog).toHaveBeenCalledWith(false);
    remove.unmount();

    state.showDeleteDialog = false;
    state.deleteLoading = false;
    const steps: Array<[number, RegExp]> = [
      [3, /Étape 3 : Paiement/],
      [1, /Étape 1/],
      [2, /Étape 2/],
      [4, /Étape 4/],
      [9, /l'étape 9/],
    ];
    state.showStepDialog = true;
    state.validatingStep = 2;
    const view = renderPage();
    for (const [step, snippet] of steps) {
      state.stepToValidate = step;
      view.rerender(<BookingDetailPage />);
      expect(screen.getByText(snippet)).toBeInTheDocument();
    }
    expect(screen.getByText('dialogue-occupé')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: "Confirmer Valider l'étape" }));
    expect(state.handleValidateStep).toHaveBeenCalled();
    state.validatingStep = null;
    view.rerender(<BookingDetailPage />);
    expect(screen.getByText('dialogue-prêt')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: "Fermer Valider l'étape" }));
    expect(state.setShowStepDialog).toHaveBeenCalledWith(false);
    expect(state.setStepToValidate).toHaveBeenCalledWith(null);
  });

  it('marque la commande terminée, avec succès, échec ou exception', async () => {
    const view = renderPage();
    await screen.findByRole('heading', { name: 'Réservation RES-9' });
    fireEvent.click(screen.getByRole('button', { name: 'Marquer terminé' }));
    state.isUpdatingStatus = true;
    view.rerender(<BookingDetailPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Fermer Marquer comme terminé' }));
    expect(screen.getByRole('heading', { name: 'Marquer comme terminé' })).toBeInTheDocument();

    state.isUpdatingStatus = false;
    view.rerender(<BookingDetailPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Fermer Marquer comme terminé' }));
    expect(screen.queryByRole('heading', { name: 'Marquer comme terminé' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Marquer terminé' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer Marquer comme terminé' }));
    await waitFor(() => expect(state.updateStatus).toHaveBeenCalledWith('FINISHED'));
    await waitFor(() => expect(notify.addSuccess).toHaveBeenCalled());
    expect(state.refetch).toHaveBeenCalled();

    state.updateStatus.mockResolvedValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Marquer terminé' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer Marquer comme terminé' }));
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la mise à jour du statut'),
    );

    state.updateStatus.mockRejectedValueOnce(new Error('statut refusé'));
    fireEvent.click(screen.getByRole('button', { name: 'Marquer terminé' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer Marquer comme terminé' }));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('statut refusé'));
    expect(log.error).toHaveBeenCalled();

    state.updateStatus.mockRejectedValueOnce('x');
    fireEvent.click(screen.getByRole('button', { name: 'Marquer terminé' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer Marquer comme terminé' }));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Erreur inconnue'));
  });

  it('demande un avis et télécharge le résumé', async () => {
    const view = renderPage();
    await screen.findByText('service-info');
    fireEvent.click(screen.getByRole('button', { name: 'Demander un avis' }));
    await waitFor(() =>
      expect(notify.addSuccess).toHaveBeenCalledWith('Email de demande de feedback envoyé avec succès'),
    );

    state.feedback = 'fail';
    fireEvent.click(screen.getByRole('button', { name: 'Demander un avis' }));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('refus'));

    state.feedback = 'empty';
    fireEvent.click(screen.getByRole('button', { name: 'Demander un avis' }));
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la demande de feedback'),
    );

    state.feedback = 'error';
    fireEvent.click(screen.getByRole('button', { name: 'Demander un avis' }));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('mail'));

    state.feedback = 'string';
    fireEvent.click(screen.getByRole('button', { name: 'Demander un avis' }));
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la demande de feedback'),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Télécharger le résumé' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fermer le résumé' }));
    expect(screen.queryByRole('button', { name: 'Confirmer le téléchargement' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger le résumé' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le téléchargement' }));
    await waitFor(() =>
      expect(notify.addSuccess).toHaveBeenCalledWith('Résumé téléchargé avec succès'),
    );
    expect(fetch).toHaveBeenCalledWith(
      '/api/bookings/bk1/download-summary',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ elements: ['client', 'paiement'] }),
      }),
    );

    state.summary = 'fail';
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger le résumé' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le téléchargement' }));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('pdf'));

    state.summary = 'empty';
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger le résumé' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le téléchargement' }));
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith('Erreur lors de la génération du résumé'),
    );

    state.summary = 'error';
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger le résumé' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le téléchargement' }));
    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('pdf cassé'));

    state.summary = 'string';
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger le résumé' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le téléchargement' }));
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith('Erreur lors du téléchargement du résumé'),
    );
    view.unmount();
  });

  it('couvre la suppression inactive', () => {
    state.deleteLoading = false;
    state.deleteLoadingFromActions = false;
    renderPage();
    expect(screen.getByText('suppression false')).toBeInTheDocument();
  });
});
