/**
 * Formulaire de demande de devis BTP : saisie, estimation du coût,
 * validation, envoi à l'API, réinitialisation et gestion des erreurs.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { notify } = vi.hoisted(() => ({
  notify: { addSuccess: vi.fn(), addError: vi.fn() },
}));

vi.mock('@/components/ui/Notification', () => ({ useNotificationManager: () => notify }));
vi.mock('react-international-phone', () => ({
  PhoneInput: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="Téléphone" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import BTPQuoteForm from '@/components/btp/BTPQuoteForm';
import { ProviderType } from '@/lib/types';

const fetchMock = vi.mocked(global.fetch);

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

const PROVIDER = {
  id: 'prov-1',
  name: 'Bâtir Sénégal SARL',
  type: ProviderType.INSTITUTION,
  specialties: ['Gros œuvre', 'Second œuvre'],
  rating: 4.6,
  reviewCount: 28,
  contact: { phone: '+221 77 000 00 00', email: 'contact@batir.sn' },
};

const field = (label: RegExp) => screen.getByLabelText(label) as HTMLInputElement;
const change = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const submitForm = (container: HTMLElement) => fireEvent.submit(container.querySelector('form')!);
const xof = (amount: number) => `${amount.toLocaleString()} XOF`.replace(/\s+/g, ' ');

function fillValidForm({ withFeature = false } = {}) {
  if (withFeature) fireEvent.click(screen.getByRole('button', { name: 'Piscine' }));
  change(field(/Type de projet/), 'RENOVATION');
  change(field(/Surface/), '120');
  change(field(/Budget estimé/), '50000000');
  change(field(/Ville/), 'Dakar');
  change(field(/Pays/), 'Sénégal');
  change(field(/Délai souhaité/), '3-6 mois');
  change(field(/Description du projet/), 'Rénovation complète de la villa');
  change(field(/Nom complet/), 'Awa Diop');
  change(field(/^Email/), 'awa@example.com');
  change(screen.getByLabelText('Téléphone'), '+221770000000');
}

describe('BTPQuoteForm', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    notify.addSuccess.mockReset();
    notify.addError.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('affiche le formulaire vide avec les boutons d\'action désactivés et sans prestataire', () => {
    render(<BTPQuoteForm />);
    expect(screen.getByRole('heading', { name: /Demande de Devis BTP/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Construction neuve' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Réparation' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Estimer le coût/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Demander un devis' })).toBeDisabled();
    expect(screen.queryByText('Prestataire sélectionné')).not.toBeInTheDocument();
    expect(screen.queryByText('Estimation')).not.toBeInTheDocument();
  });

  it('affiche les coordonnées du prestataire sélectionné', () => {
    render(<BTPQuoteForm provider={PROVIDER} />);
    expect(screen.getByText('Prestataire sélectionné')).toBeInTheDocument();
    expect(screen.getByText('Bâtir Sénégal SARL')).toBeInTheDocument();
    expect(screen.getByText('+221 77 000 00 00')).toBeInTheDocument();
    expect(screen.getByText('contact@batir.sn')).toBeInTheDocument();
    expect(screen.getByText('4.6')).toBeInTheDocument();
    expect(screen.getByText('(28 avis)')).toBeInTheDocument();
  });

  it('bascule les fonctionnalités souhaitées', () => {
    render(<BTPQuoteForm />);
    const piscine = screen.getByRole('button', { name: 'Piscine' });
    expect(piscine).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(piscine);
    expect(piscine).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(piscine);
    expect(piscine).toHaveAttribute('aria-pressed', 'false');
  });

  it('ne garde que les chiffres et limite la longueur de la surface et du budget', () => {
    render(<BTPQuoteForm />);
    change(field(/Surface/), '123456789');
    expect(field(/Surface/).value).toBe('1234567');
    change(field(/Budget estimé/), '1234567890123');
    expect(field(/Budget estimé/).value).toBe('12345678901');
  });

  it('active l\'estimation seulement avec un type de projet et une surface positive', () => {
    render(<BTPQuoteForm />);
    const estimate = screen.getByRole('button', { name: /Estimer le coût/ });
    change(field(/Type de projet/), 'NEW_CONSTRUCTION');
    expect(estimate).toBeDisabled();
    change(field(/Surface/), '0');
    expect(estimate).toBeDisabled();
    change(field(/Surface/), '80');
    expect(estimate).toBeEnabled();
  });

  it('calcule l\'estimation à partir de la surface et des fonctionnalités', () => {
    render(<BTPQuoteForm />);
    change(field(/Type de projet/), 'EXTENSION');
    change(field(/Surface/), '100');
    fireEvent.click(screen.getByRole('button', { name: 'Piscine' }));
    fireEvent.click(screen.getByRole('button', { name: 'Garage' }));
    fireEvent.click(screen.getByRole('button', { name: /Estimer le coût/ }));

    const expected = 100 * 150000 * (1 * 1.2 * 1.15);
    expect(screen.getByText('Estimation')).toBeInTheDocument();
    expect(screen.getByText(xof(expected))).toBeInTheDocument();
    expect(screen.getByText(/Estimation basée sur\s+100\s+m²/)).toBeInTheDocument();
  });

  it('calcule l\'estimation de base sans fonctionnalité', () => {
    render(<BTPQuoteForm />);
    change(field(/Type de projet/), 'REPAIR');
    change(field(/Surface/), '10');
    fireEvent.click(screen.getByRole('button', { name: /Estimer le coût/ }));
    expect(screen.getByText(xof(1500000))).toBeInTheDocument();
  });

  it('affiche les erreurs de validation et n\'appelle pas l\'API si le formulaire est vide', () => {
    const { container } = render(<BTPQuoteForm />);
    submitForm(container);
    expect(screen.getByText('Type de projet requis')).toBeInTheDocument();
    expect(screen.getByText('Surface requise (>0)')).toBeInTheDocument();
    expect(screen.getByText('Ville requise')).toBeInTheDocument();
    expect(screen.getByText('Pays requis')).toBeInTheDocument();
    expect(screen.getByText('Nom requis')).toBeInTheDocument();
    expect(screen.getByText('Email requis')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('efface l\'erreur d\'un champ dès qu\'il est modifié', () => {
    const { container } = render(<BTPQuoteForm />);
    submitForm(container);
    change(field(/Ville/), 'Thiès');
    expect(screen.queryByText('Ville requise')).not.toBeInTheDocument();
    change(field(/Nom complet/), 'Moussa');
    expect(screen.queryByText('Nom requis')).not.toBeInTheDocument();
    change(field(/Surface/), '50');
    expect(screen.queryByText('Surface requise (>0)')).not.toBeInTheDocument();
  });

  it('signale un email et un téléphone invalides', () => {
    const { container } = render(<BTPQuoteForm />);
    fillValidForm();
    change(field(/^Email/), 'awa-at-example');
    change(screen.getByLabelText('Téléphone'), 'abc');
    submitForm(container);
    expect(screen.getByText('Email invalide')).toBeInTheDocument();
    expect(screen.getByText('Numéro de téléphone invalide')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    change(screen.getByLabelText('Téléphone'), '+33 6 12 34 56 78');
    expect(screen.queryByText('Numéro de téléphone invalide')).not.toBeInTheDocument();
  });

  it('met à jour le niveau d\'urgence sélectionné', () => {
    render(<BTPQuoteForm />);
    change(field(/Niveau d'urgence/), 'Faible');
    expect((field(/Niveau d'urgence/) as unknown as HTMLSelectElement).value).toBe('Faible');
  });

  it('envoie la demande, notifie le succès et réinitialise le formulaire', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    const { container } = render(<BTPQuoteForm provider={PROVIDER} />);
    fillValidForm({ withFeature: true });
    fireEvent.click(screen.getByRole('button', { name: /Estimer le coût/ }));
    expect(screen.getByText('Estimation')).toBeInTheDocument();

    submitForm(container);

    await waitFor(() =>
      expect(notify.addSuccess).toHaveBeenCalledWith('Votre demande de devis a été envoyée avec succès !'),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/btp/quote');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toMatchObject({
      projectType: 'RENOVATION',
      area: 120,
      budget: 50000000,
      features: ['piscine'],
      timeline: '3-6 mois',
      location: { city: 'Dakar', country: 'Sénégal' },
      contact: { name: 'Awa Diop', email: 'awa@example.com', phone: '+221770000000' },
      description: 'Rénovation complète de la villa',
      providerId: 'prov-1',
    });

    expect(field(/Ville/).value).toBe('');
    expect(field(/Nom complet/).value).toBe('');
    expect(screen.getByRole('button', { name: 'Piscine' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByText('Estimation')).not.toBeInTheDocument();
    expect(notify.addError).not.toHaveBeenCalled();
  });

  it('affiche « Envoi en cours... » pendant l\'envoi', async () => {
    let resolve!: (r: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => { resolve = r; }));
    const { container } = render(<BTPQuoteForm />);
    fillValidForm();
    submitForm(container);

    expect(await screen.findByRole('button', { name: 'Envoi en cours...' })).toBeDisabled();
    resolve(jsonResponse(200, { success: true }));
    expect(await screen.findByRole('button', { name: 'Demander un devis' })).toBeInTheDocument();
  });

  it('notifie le message d\'erreur renvoyé par l\'API et conserve la saisie', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { success: false, error: 'Surface invalide' }));
    const { container } = render(<BTPQuoteForm />);
    fillValidForm();
    submitForm(container);

    await waitFor(() => expect(notify.addError).toHaveBeenCalledWith('Surface invalide'));
    expect(notify.addSuccess).not.toHaveBeenCalled();
    expect(field(/Ville/).value).toBe('Dakar');
  });

  it('notifie le message par défaut si l\'API échoue sans message', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: false }));
    const { container } = render(<BTPQuoteForm />);
    fillValidForm();
    submitForm(container);
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith("Erreur lors de l'envoi de la demande"),
    );
  });

  it('notifie le message par défaut si l\'erreur n\'est pas une Error', async () => {
    fetchMock.mockRejectedValueOnce('réseau coupé');
    const { container } = render(<BTPQuoteForm />);
    fillValidForm();
    submitForm(container);
    await waitFor(() =>
      expect(notify.addError).toHaveBeenCalledWith("Erreur lors de l'envoi de la demande"),
    );
    expect(screen.getByRole('button', { name: 'Demander un devis' })).toBeInTheDocument();
  });
});
