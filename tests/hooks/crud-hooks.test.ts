/**
 * Hooks de lecture et d'écriture via l'API : spécialités, service, factures, adresse de
 * facturation et validation d'étape de réservation.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  addSuccess: vi.fn(),
  addError: vi.fn(),
  captureException: vi.fn(),
}));

vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => ({ addSuccess: h.addSuccess, addError: h.addError }),
}));
vi.mock('@sentry/nextjs', () => ({ captureException: h.captureException }));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { useBeneficiaryStats } from '@/hooks/beneficiaries/useBeneficiaryStats';
import { useBookingStepValidation } from '@/hooks/bookings/useBookingStepValidation';
import { useInvoiceCreate } from '@/hooks/invoices/useInvoiceCreate';
import { useInvoiceEdit } from '@/hooks/invoices/useInvoiceEdit';
import { useBillingAddressCreate } from '@/hooks/payments/useBillingAddressCreate';
import { useService } from '@/hooks/services/useService';
import { useSpeciality } from '@/hooks/specialities/useSpeciality';
import { useSpecialityCreate } from '@/hooks/specialities/useSpecialityCreate';
import { useSpecialityEdit } from '@/hooks/specialities/useSpecialityEdit';

const fetchMock = vi.fn();
const respond = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });
const brokenJson = (status: number) => ({
  ok: false,
  status,
  json: async () => {
    throw new Error('corps vide');
  },
});

const DATED = {
  issueDate: '2026-12-01',
  dueDate: '2026-12-31',
  paidDate: '2026-12-10',
  paymentDate: '2026-12-10',
  createdAt: '2026-12-01',
  updatedAt: '2026-12-02',
};

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useSpeciality', () => {
  it('charge une spécialité avec ses dates, ou des dates par défaut', async () => {
    const { result } = renderHook(() => useSpeciality());
    fetchMock.mockResolvedValueOnce(respond({ success: true, speciality: { _id: 's1', createdAt: '2026-01-01', updatedAt: '2026-01-02' } }));
    await act(() => result.current.fetchSpeciality('s1'));
    expect(fetchMock).toHaveBeenCalledWith('/api/specialities/s1');
    expect(result.current.speciality).toMatchObject({ _id: 's1', createdAt: new Date('2026-01-01'), updatedAt: new Date('2026-01-02') });

    fetchMock.mockResolvedValueOnce(respond({ success: true, speciality: { _id: 's2' } }));
    await act(() => result.current.fetchSpeciality('s2'));
    expect(result.current.speciality?.createdAt).toBeInstanceOf(Date);
    expect(result.current.loading).toBe(false);
  });

  it.each([
    [respond({}, 404), 'Spécialité non trouvée'],
    [respond({}, 500), 'Erreur lors de la récupération de la spécialité'],
    [respond({ success: false, error: 'Archivée' }), 'Archivée'],
    [respond({ success: true }), 'Erreur inconnue'],
  ])('signale l’erreur de lecture %#', async (response, message) => {
    const { result } = renderHook(() => useSpeciality());
    fetchMock.mockResolvedValueOnce(response);
    await act(() => result.current.fetchSpeciality('s1'));
    expect(result.current.error).toBe(message);
  });

  it('supprime, et propage les erreurs de suppression', async () => {
    const { result } = renderHook(() => useSpeciality());
    fetchMock.mockResolvedValueOnce(respond({ success: true }));
    await act(() => result.current.deleteSpeciality('s1'));
    expect(fetchMock).toHaveBeenCalledWith('/api/specialities/s1', { method: 'DELETE' });
    expect(result.current.error).toBeNull();

    const cases: Array<[unknown, string]> = [
      [respond({}, 404), 'Spécialité non trouvée'],
      [respond({}, 500), 'Erreur lors de la suppression'],
      [respond({ success: false, error: 'Utilisée' }), 'Utilisée'],
      [respond({ success: false }), 'Erreur inconnue'],
    ];
    for (const [response, message] of cases) {
      fetchMock.mockResolvedValueOnce(response);
      await act(async () => {
        await expect(result.current.deleteSpeciality('s1')).rejects.toThrow(message);
      });
      expect(result.current.error).toBe(message);
    }

    fetchMock.mockRejectedValueOnce('coupure');
    await act(async () => {
      await expect(result.current.deleteSpeciality('s1')).rejects.toBe('coupure');
    });
    expect(result.current.error).toBe('Erreur inconnue');
  });
});

describe('useSpecialityCreate', () => {
  it('crée la spécialité et notifie', async () => {
    const { result } = renderHook(() => useSpecialityCreate());
    fetchMock.mockResolvedValueOnce(respond({ success: true, speciality: { _id: 's1', name: 'Cardio', createdAt: '2026-01-01' } }));
    let created: unknown;
    await act(async () => {
      created = await result.current.createSpeciality({ name: 'Cardio' });
    });
    expect(created).toMatchObject({ _id: 's1', createdAt: new Date('2026-01-01') });
    expect((created as { updatedAt: unknown }).updatedAt).toBeInstanceOf(Date);
    expect(fetchMock).toHaveBeenCalledWith('/api/specialities', expect.objectContaining({ method: 'POST', body: JSON.stringify({ name: 'Cardio' }) }));
    expect(h.addSuccess).toHaveBeenCalledWith('Spécialité créée avec succès !');

    fetchMock.mockResolvedValueOnce(respond({ success: true, speciality: { _id: 's2', updatedAt: '2026-01-03' } }));
    await act(async () => {
      created = await result.current.createSpeciality({});
    });
    expect(created).toMatchObject({ updatedAt: new Date('2026-01-03') });
  });

  it.each([
    [respond({ error: 'Nom requis' }, 400), 'Nom requis', false],
    [brokenJson(400), 'Données invalides', false],
    [respond({}, 401), 'Non autorisé', false],
    [respond({}, 403), 'Permissions insuffisantes', false],
    [respond({}, 409), 'Une spécialité avec ce nom existe déjà', false],
    [respond({}, 503), 'Erreur lors de la création de la spécialité', true],
    [respond({ success: false, error: 'Refusé' }), 'Refusé', false],
    [respond({ success: true }), 'Données invalides reçues du serveur', false],
  ])('renvoie null et notifie l’erreur %#', async (response, message, reported) => {
    const { result } = renderHook(() => useSpecialityCreate());
    fetchMock.mockResolvedValueOnce(response);
    let created: unknown = 'non nul';
    await act(async () => {
      created = await result.current.createSpeciality({ name: 'X' });
    });
    expect(created).toBeNull();
    expect(result.current.error).toBe(message);
    expect(h.addError).toHaveBeenCalledWith(message);
    expect(h.captureException).toHaveBeenCalledTimes(reported ? 1 : 0);
  });

  it('remonte une panne réseau à Sentry', async () => {
    const { result } = renderHook(() => useSpecialityCreate());
    fetchMock.mockRejectedValueOnce(new Error('réseau')).mockRejectedValueOnce('coupure');
    await act(() => result.current.createSpeciality({}));
    expect(result.current.error).toBe('réseau');
    expect(h.addError).toHaveBeenCalledWith('Erreur lors de la création de la spécialité');
    await act(() => result.current.createSpeciality({}));
    expect(result.current.error).toBe('Erreur inconnue');
    expect(h.captureException).toHaveBeenCalledTimes(2);
  });
});

describe('useSpecialityEdit', () => {
  it('met à jour et convertit les dates', async () => {
    const { result } = renderHook(() => useSpecialityEdit());
    fetchMock.mockResolvedValueOnce(respond({ success: true, speciality: { _id: 's1', createdAt: '2026-01-01', updatedAt: '2026-01-02' } }));
    let updated: unknown;
    await act(async () => {
      updated = await result.current.updateSpeciality('s1', { name: 'Cardio' });
    });
    expect(updated).toMatchObject({ createdAt: new Date('2026-01-01'), updatedAt: new Date('2026-01-02') });
    expect(fetchMock).toHaveBeenCalledWith('/api/specialities/s1', expect.objectContaining({ method: 'PUT' }));

    fetchMock.mockResolvedValueOnce(respond({ success: true, speciality: { _id: 's1' } }));
    await act(async () => {
      updated = await result.current.updateSpeciality('s1', {});
    });
    expect((updated as { createdAt: unknown }).createdAt).toBeInstanceOf(Date);
  });

  it.each([
    [respond({}, 404), 'Spécialité non trouvée'],
    [respond({}, 403), 'Permissions insuffisantes'],
    [respond({ error: 'Nom déjà pris' }, 409), 'Nom déjà pris'],
    [respond({}, 409), 'Conflit lors de la mise à jour'],
    [respond({}, 500), 'Erreur lors de la mise à jour de la spécialité'],
    [respond({ success: false, error: 'Verrouillée' }), 'Verrouillée'],
    [respond({ success: true }), 'Erreur inconnue'],
  ])('propage l’erreur %#', async (response, message) => {
    const { result } = renderHook(() => useSpecialityEdit());
    fetchMock.mockResolvedValueOnce(response);
    await act(async () => {
      await expect(result.current.updateSpeciality('s1', {})).rejects.toThrow(message);
    });
    expect(result.current.error).toBe(message);
  });

  it('affiche une erreur inconnue pour un rejet non Error', async () => {
    const { result } = renderHook(() => useSpecialityEdit());
    fetchMock.mockRejectedValueOnce('coupure');
    await act(async () => {
      await expect(result.current.updateSpeciality('s1', {})).rejects.toBe('coupure');
    });
    expect(result.current.error).toBe('Erreur inconnue');
  });
});

describe('useService', () => {
  it('ne charge rien sans identifiant', async () => {
    const { result } = renderHook(() => useService(undefined));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.service).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('charge le service au format data ou service', async () => {
    fetchMock.mockResolvedValueOnce(respond({ success: true, data: { id: 'svc 1' } }));
    const { result } = renderHook(() => useService('svc 1'));
    await waitFor(() => expect(result.current.service).toEqual({ id: 'svc 1' }));
    expect(fetchMock).toHaveBeenCalledWith('/api/services/svc%201', expect.objectContaining({ cache: 'no-store' }));

    fetchMock.mockResolvedValueOnce(respond({ success: true, service: { id: 'svc 2' } }));
    await act(() => result.current.refetch());
    expect(result.current.service).toEqual({ id: 'svc 2' });
  });

  it.each([
    [respond({ error: 'Supprimé' }, 404), 'Supprimé', false],
    [brokenJson(404), 'Service non trouvé', false],
    [respond({}, 502), 'Erreur lors de la récupération du service', true],
    [respond({ success: false, error: 'Masqué' }), 'Masqué', false],
    [respond({ success: false }), 'Données invalides reçues du serveur', false],
    [respond({ success: true }), 'Service non trouvé dans la réponse', false],
  ])('signale l’erreur %#', async (response, message, reported) => {
    fetchMock.mockResolvedValueOnce(response);
    const { result } = renderHook(() => useService('svc'));
    await waitFor(() => expect(result.current.error).toBe(message));
    expect(result.current.service).toBeNull();
    expect(h.captureException).toHaveBeenCalledTimes(reported ? 1 : 0);
  });

  it('remonte une panne réseau, avec un message par défaut', async () => {
    fetchMock.mockRejectedValueOnce(new Error('réseau'));
    const { result } = renderHook(() => useService('svc'));
    await waitFor(() => expect(result.current.error).toBe('réseau'));

    fetchMock.mockRejectedValueOnce({});
    await act(() => result.current.refetch());
    expect(result.current.error).toBe('Erreur lors de la récupération du service');
    expect(h.captureException).toHaveBeenCalledTimes(2);
  });
});

describe('useInvoiceCreate et useInvoiceEdit', () => {
  it('crée une facture et convertit ses dates', async () => {
    const { result } = renderHook(() => useInvoiceCreate());
    fetchMock.mockResolvedValueOnce(respond({ success: true, invoice: { _id: 'i1', ...DATED } }));
    let invoice: unknown;
    await act(async () => {
      invoice = await result.current.createInvoice({ amount: 10 } as never);
    });
    expect(invoice).toMatchObject({ _id: 'i1', dueDate: new Date('2026-12-31'), paidDate: new Date('2026-12-10') });
    expect(h.addSuccess).toHaveBeenCalledWith('Facture créée avec succès');

    fetchMock.mockResolvedValueOnce(respond({ success: true, invoice: { _id: 'i2' } }));
    await act(async () => {
      invoice = await result.current.createInvoice({});
    });
    expect(invoice).toMatchObject({ paidDate: undefined, paymentDate: undefined });
    expect((invoice as { issueDate: unknown }).issueDate).toBeInstanceOf(Date);
    expect(result.current.creating).toBe(false);
  });

  it.each([
    [respond({ error: 'Montant requis' }, 400), 'Montant requis'],
    [brokenJson(400), 'Données invalides'],
    [respond({}, 403), 'Accès non autorisé'],
    [respond({ error: 'Quota atteint' }, 500), 'Quota atteint'],
    [respond({}, 500), 'Erreur lors de la création de la facture'],
    [respond({ success: false, error: 'Refusée' }), 'Refusée'],
    [respond({ success: true }), 'Format de réponse invalide'],
  ])('propage l’erreur de création %#', async (response, message) => {
    const { result } = renderHook(() => useInvoiceCreate());
    fetchMock.mockResolvedValueOnce(response);
    await act(async () => {
      await expect(result.current.createInvoice({})).rejects.toThrow(message);
    });
    expect(result.current.error).toBe(message);
    expect(h.addError).toHaveBeenCalledWith(message);
  });

  it('affiche une erreur inconnue pour un rejet non Error à la création', async () => {
    const { result } = renderHook(() => useInvoiceCreate());
    fetchMock.mockRejectedValueOnce('coupure');
    await act(async () => {
      await expect(result.current.createInvoice({})).rejects.toBe('coupure');
    });
    expect(result.current.error).toBe('Erreur inconnue');
  });

  it('met à jour une facture et convertit ses dates', async () => {
    const { result } = renderHook(() => useInvoiceEdit());
    fetchMock.mockResolvedValueOnce(respond({ success: true, invoice: { _id: 'i1', ...DATED } }));
    let invoice: unknown;
    await act(async () => {
      invoice = await result.current.updateInvoice('i1', {});
    });
    expect(invoice).toMatchObject({ paymentDate: new Date('2026-12-10'), createdAt: new Date('2026-12-01') });
    expect(fetchMock).toHaveBeenCalledWith('/api/invoices/i1', expect.objectContaining({ method: 'PUT' }));

    fetchMock.mockResolvedValueOnce(respond({ success: true, invoice: { _id: 'i1' } }));
    await act(async () => {
      invoice = await result.current.updateInvoice('i1', {});
    });
    expect((invoice as { updatedAt: unknown }).updatedAt).toBeInstanceOf(Date);
    expect(result.current.saving).toBe(false);
  });

  it.each([
    [respond({}, 404), 'Facture non trouvée'],
    [respond({}, 403), 'Accès non autorisé'],
    [respond({ error: 'Date invalide' }, 400), 'Date invalide'],
    [respond({}, 400), 'Données invalides'],
    [respond({}, 500), 'Erreur lors de la mise à jour de la facture'],
    [respond({ success: false, error: 'Payée' }), 'Payée'],
    [respond({ success: true }), 'Format de réponse invalide'],
  ])('propage l’erreur de mise à jour %#', async (response, message) => {
    const { result } = renderHook(() => useInvoiceEdit());
    fetchMock.mockResolvedValueOnce(response);
    await act(async () => {
      await expect(result.current.updateInvoice('i1', {})).rejects.toThrow(message);
    });
    expect(result.current.error).toBe(message);
  });

  it('affiche une erreur inconnue pour un rejet non Error à la mise à jour', async () => {
    const { result } = renderHook(() => useInvoiceEdit());
    fetchMock.mockRejectedValueOnce('coupure');
    await act(async () => {
      await expect(result.current.updateInvoice('i1', {})).rejects.toBe('coupure');
    });
    expect(result.current.error).toBe('Erreur inconnue');
  });
});

describe('useBillingAddressCreate', () => {
  const form = { name: 'Maison', address: '1 rue A', city: 'Dakar', postalCode: '10000', country: 'SN', isDefault: true, type: 'home' as const };

  it('envoie l’adresse avec les champs optionnels vides et notifie', async () => {
    const { result } = renderHook(() => useBillingAddressCreate());
    fetchMock.mockResolvedValueOnce(respond({ success: true, address: { id: 'a1' } }));
    let address: unknown;
    await act(async () => {
      address = await result.current.createAddress(form);
    });
    expect(address).toEqual({ id: 'a1' });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ ...form, address2: '', state: '', phone: '' });
    expect(h.addSuccess).toHaveBeenCalledWith('Adresse de facturation ajoutée avec succès !');

    fetchMock.mockResolvedValueOnce(respond({ success: true, address: { id: 'a2' } }));
    await act(() => result.current.createAddress({ ...form, address2: 'Bât B', state: 'DK', phone: '+221' }));
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).toMatchObject({ address2: 'Bât B', state: 'DK', phone: '+221' });
  });

  it.each([
    [respond({ error: 'Code postal invalide' }, 400), 'Code postal invalide', false],
    [brokenJson(400), 'Données invalides', false],
    [respond({}, 401), 'Non autorisé', false],
    [respond({}, 500), "Erreur lors de l'ajout de l'adresse", true],
    [respond({ success: false, error: 'Doublon' }), 'Doublon', false],
    [respond({ success: true }), 'Données invalides reçues du serveur', false],
  ])('renvoie null et notifie l’erreur %#', async (response, message, reported) => {
    const { result } = renderHook(() => useBillingAddressCreate());
    fetchMock.mockResolvedValueOnce(response);
    let address: unknown = 'non nul';
    await act(async () => {
      address = await result.current.createAddress(form);
    });
    expect(address).toBeNull();
    expect(result.current.error).toBe(message);
    expect(h.addError).toHaveBeenCalledWith(message);
    expect(h.captureException).toHaveBeenCalledTimes(reported ? 1 : 0);
  });

  it('remonte une panne réseau', async () => {
    const { result } = renderHook(() => useBillingAddressCreate());
    fetchMock.mockRejectedValueOnce(new Error('réseau')).mockRejectedValueOnce('coupure');
    await act(() => result.current.createAddress(form));
    expect(result.current.error).toBe('réseau');
    await act(() => result.current.createAddress(form));
    expect(result.current.error).toBe('Erreur inconnue');
    expect(h.addError).toHaveBeenCalledWith("Erreur lors de l'ajout de l'adresse");
    expect(h.captureException).toHaveBeenCalledTimes(2);
  });
});

describe('useBeneficiaryStats', () => {
  it('compte comptes, activité et répartitions', () => {
    const { result } = renderHook(() =>
      useBeneficiaryStats([
        { relationship: 'PARENT', hasAccount: true, isActive: true, location: { country: 'SN', city: 'Dakar' } },
        { relationship: 'PARENT', isActive: false, location: { country: 'SN' } },
        { relationship: 'SIBLING', hasAccount: true, isActive: true, location: { city: 'Abidjan' } },
        {},
      ] as never),
    );
    expect(result.current).toEqual({
      total: 4,
      active: 2,
      inactive: 2,
      withAccount: 2,
      withoutAccount: 2,
      byRelationship: { PARENT: 2, SIBLING: 1 },
      byCountry: { SN: 2 },
      byCity: { Dakar: 1, Abidjan: 1 },
    });
  });

  it('accepte une liste absente', () => {
    expect(renderHook(() => useBeneficiaryStats(undefined as never)).result.current.total).toBe(0);
  });
});

describe('useBookingStepValidation', () => {
  const booking = { _id: 'b1' } as never;
  const setup = (overrides: Partial<Parameters<typeof useBookingStepValidation>[0]> = {}) => {
    const refetch = vi.fn().mockResolvedValue(undefined);
    const onResendPaymentLink = vi.fn().mockResolvedValue(undefined);
    const hook = renderHook(() =>
      useBookingStepValidation({ booking, bookingId: 'b/1', refetch, onResendPaymentLink, ...overrides }),
    );
    return { ...hook, refetch, onResendPaymentLink };
  };

  it('ne fait rien sans réservation', async () => {
    const { result, onResendPaymentLink } = setup({ booking: null });
    act(() => result.current.handleValidateStepClick(2));
    expect(result.current.showValidateStepDialog).toBe(false);
    await act(() => result.current.handleValidateStep());
    await act(() => result.current.handleResendPaymentLink());
    expect(fetchMock).not.toHaveBeenCalled();
    expect(onResendPaymentLink).not.toHaveBeenCalled();
  });

  it('ne valide rien sans étape choisie', async () => {
    const { result } = setup();
    await act(() => result.current.handleValidateStep());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('valide une étape, ferme la boîte de dialogue et recharge', async () => {
    const { result, refetch } = setup();
    act(() => result.current.handleValidateStepClick(2));
    expect(result.current).toMatchObject({ showValidateStepDialog: true, stepToValidate: 2 });

    fetchMock.mockResolvedValueOnce(respond({ success: true }));
    await act(() => result.current.handleValidateStep());
    expect(fetchMock).toHaveBeenCalledWith('/api/bookings/b%2F1/validate-step', expect.objectContaining({ method: 'POST', body: JSON.stringify({ step: 2 }) }));
    expect(h.addSuccess).toHaveBeenCalledWith('Étape 2 : Sélection du service validée avec succès');
    expect(result.current).toMatchObject({ showValidateStepDialog: false, stepToValidate: null, validatingStep: null });
    expect(refetch).toHaveBeenCalled();
  });

  it('annonce l’envoi du lien de paiement à l’étape 3 et nomme une étape inconnue', async () => {
    const { result } = setup();
    act(() => result.current.handleValidateStepClick(3));
    fetchMock.mockResolvedValueOnce(respond({ success: true }));
    await act(() => result.current.handleValidateStep());
    expect(h.addSuccess).toHaveBeenCalledWith(
      'Étape 3 : Paiement validée avec succès. Un lien de paiement a été envoyé au client par email.',
    );

    act(() => result.current.handleValidateStepClick(7));
    fetchMock.mockResolvedValueOnce(respond({ success: true }));
    await act(() => result.current.handleValidateStep());
    expect(h.addSuccess).toHaveBeenLastCalledWith('Étape 7 validée avec succès');
  });

  it.each([
    [respond({ error: 'Paiement manquant', code: 'STEP_VALIDATION_ERROR' }, 400), 'Paiement manquant'],
    [respond({}, 500), "Erreur lors de la validation de l'étape"],
    [respond({ success: false }), "Erreur lors de la validation de l'étape"],
  ])('notifie le refus ou l’échec %#', async (response, message) => {
    const { result, refetch } = setup();
    act(() => result.current.handleValidateStepClick(1));
    fetchMock.mockResolvedValueOnce(response);
    await act(() => result.current.handleValidateStep());
    expect(h.addError).toHaveBeenCalledWith(message);
    expect(result.current.showValidateStepDialog).toBe(true);
    expect(refetch).not.toHaveBeenCalled();
  });

  it('notifie une panne réseau', async () => {
    const { result } = setup();
    act(() => result.current.handleValidateStepClick(1));
    fetchMock.mockRejectedValueOnce(new Error('réseau')).mockRejectedValueOnce('coupure');
    await act(() => result.current.handleValidateStep());
    expect(h.addError).toHaveBeenCalledWith('Erreur lors de la validation : réseau');
    await act(() => result.current.handleValidateStep());
    expect(h.addError).toHaveBeenLastCalledWith('Erreur lors de la validation : Erreur inconnue');
  });

  it('ignore un second clic pendant la validation', async () => {
    const { result } = setup();
    act(() => result.current.handleValidateStepClick(1));
    let release!: (value: unknown) => void;
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
    await act(async () => {
      const first = result.current.handleValidateStep();
      await result.current.handleValidateStep();
      release(respond({ success: true }));
      await first;
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('renvoie le lien de paiement, ou notifie l’échec', async () => {
    const { result, refetch, onResendPaymentLink } = setup();
    await act(() => result.current.handleResendPaymentLink());
    expect(onResendPaymentLink).toHaveBeenCalled();
    expect(h.addSuccess).toHaveBeenCalledWith('Lien de paiement renvoyé avec succès au client');
    expect(refetch).toHaveBeenCalled();
    expect(result.current.resendingPaymentLink).toBe(false);

    onResendPaymentLink.mockRejectedValueOnce(new Error('SMTP')).mockRejectedValueOnce('coupure');
    await act(() => result.current.handleResendPaymentLink());
    expect(h.addError).toHaveBeenCalledWith("Erreur lors de l'envoi : SMTP");
    await act(() => result.current.handleResendPaymentLink());
    expect(h.addError).toHaveBeenLastCalledWith("Erreur lors de l'envoi : Erreur inconnue");
  });
});
