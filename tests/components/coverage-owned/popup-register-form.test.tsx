/**
 * Inscription en popup après paiement : préremplissage, erreurs et succès.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const notifications = vi.hoisted(() => ({ addSuccess: vi.fn(), addError: vi.fn() }));

vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => notifications,
}));

vi.mock('react-international-phone', () => ({
  PhoneInput: ({ value, onChange }: { value: string; onChange: (valeur: string) => void }) => (
    <input aria-label="Téléphone" value={value} onChange={event => onChange(event.target.value)} />
  ),
}));

import { PopupRegisterForm } from '@/components/features/auth/PopupRegisterForm';

const reservation = {
  requester: {
    firstName: 'Awa',
    lastName: 'Diallo',
    email: 'awa@example.com',
    phone: '+33601020304',
  },
  recipient: { firstName: 'Moussa', lastName: 'Diallo', phone: '0600000000' },
  country: 'france',
  address1: '1 rue des Lilas',
  postalCode: '75011',
  city: 'Paris',
};

function remplirSecurite() {
  fireEvent.change(document.getElementById('popup-register-form-password')!, { target: { value: 'Secret123' } });
  fireEvent.change(document.getElementById('popup-register-form-confirm-password')!, {
    target: { value: 'Secret123' },
  });
  fireEvent.change(screen.getByLabelText(/Question de sécurité/), { target: { value: 'pet' } });
  fireEvent.change(screen.getByLabelText('Réponse *'), { target: { value: 'Minou' } });
  fireEvent.click(screen.getByRole('checkbox', { name: /conditions générales/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: /promotions/ }));
}

describe('PopupRegisterForm', () => {
  beforeEach(() => {
    localStorage.clear();
    notifications.addSuccess.mockReset();
    vi.mocked(fetch).mockReset();
  });

  it('affiche le formulaire vide et ignore une soumission incomplète', () => {
    const onClose = vi.fn();
    render(<PopupRegisterForm onClose={onClose} onSuccess={vi.fn()} />);
    expect(screen.getByText('Finalisez votre inscription')).toBeInTheDocument();
    expect(screen.getByText('Paiement réussi !')).toBeInTheDocument();
    const creer = screen.getByRole('button', { name: 'Créer mon compte' });
    expect(creer).toBeDisabled();
    creer.removeAttribute('disabled');
    fireEvent.click(creer);
    expect(fetch).not.toHaveBeenCalled();

    fireEvent.click(document.querySelector('button')!);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('ignore un brouillon illisible et préremplit un brouillon valide', async () => {
    localStorage.setItem('bookingData', '{');
    const vue = render(<PopupRegisterForm onClose={vi.fn()} onSuccess={vi.fn()} />);
    expect(document.getElementById('popup-register-form-first-name')).toHaveValue('');
    vue.unmount();

    localStorage.setItem('bookingData', JSON.stringify({ ...reservation, address2: 'Bâtiment B' }));
    render(<PopupRegisterForm onClose={vi.fn()} onSuccess={vi.fn()} />);
    await waitFor(() => expect(document.getElementById('popup-register-form-first-name')).toHaveValue('Awa'));
    expect(document.getElementById('popup-register-form-address2')).toHaveValue('Bâtiment B');
    expect(screen.getByLabelText('Téléphone')).toHaveValue('+33601020304');
  });

  it('crée le compte, bascule les mots de passe et affiche les erreurs', async () => {
    localStorage.setItem('bookingData', JSON.stringify(reservation));
    const onClose = vi.fn();
    const onSuccess = vi.fn();
    let resoudre: (valeur: unknown) => void = () => undefined;
    vi.mocked(fetch).mockImplementation(
      () =>
        new Promise(resolve => {
          resoudre = resolve as (valeur: unknown) => void;
        }),
    );
    const vue = render(<PopupRegisterForm onClose={onClose} onSuccess={onSuccess} />);
    await waitFor(() => expect(document.getElementById('popup-register-form-city')).toHaveValue('Paris'));

    const motDePasse = document.getElementById('popup-register-form-password') as HTMLInputElement;
    const confirmation = document.getElementById('popup-register-form-confirm-password') as HTMLInputElement;
    expect(motDePasse.type).toBe('password');
    fireEvent.click(motDePasse.parentElement!.querySelector('button')!);
    fireEvent.click(confirmation.parentElement!.querySelector('button')!);
    expect(motDePasse.type).toBe('text');
    expect(confirmation.type).toBe('text');

    remplirSecurite();
    fireEvent.click(screen.getByRole('button', { name: 'Créer mon compte' }));
    expect(await screen.findByRole('button', { name: 'Création du compte...' })).toBeDisabled();

    resoudre({ ok: true, json: async () => ({}) });
    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
    expect(onClose).toHaveBeenCalled();
    expect(notifications.addSuccess).toHaveBeenCalledWith(expect.stringContaining('Compte créé'), 6000);
    expect(localStorage.getItem('bookingData')).toBeNull();
    vue.unmount();

    vi.mocked(fetch).mockResolvedValueOnce({ ok: false, json: async () => ({ error: 'Email déjà utilisé' }) } as Response);
    render(<PopupRegisterForm onClose={vi.fn()} onSuccess={vi.fn()} />);
    expect(await screen.findByLabelText('Prénom *')).toBeInTheDocument();
    fireEvent.change(document.getElementById('popup-register-form-first-name')!, { target: { value: 'Bo' } });
    fireEvent.change(document.getElementById('popup-register-form-last-name')!, { target: { value: 'Ndiaye' } });
    fireEvent.change(document.getElementById('popup-register-form-email')!, { target: { value: 'bo@example.com' } });
    fireEvent.change(screen.getAllByLabelText('Téléphone').at(-1)!, { target: { value: '+33600000000' } });
    fireEvent.change(screen.getAllByLabelText(/Pays de résidence/).at(-1)!, { target: { value: 'germany' } });
    fireEvent.change(document.querySelectorAll('#popup-register-form-address1')[1] ?? document.getElementById('popup-register-form-address1')!, {
      target: { value: '2 place' },
    });
    const adresses = document.querySelectorAll('#popup-register-form-address1');
    const codes = document.querySelectorAll('#popup-register-form-postal-code');
    const villes = document.querySelectorAll('#popup-register-form-city');
    fireEvent.change(adresses[adresses.length - 1]!, { target: { value: '2 place' } });
    fireEvent.change(codes[codes.length - 1]!, { target: { value: '69001' } });
    fireEvent.change(villes[villes.length - 1]!, { target: { value: 'Lyon' } });
    const mots = document.querySelectorAll('#popup-register-form-password');
    const confirms = document.querySelectorAll('#popup-register-form-confirm-password');
    fireEvent.change(mots[mots.length - 1]!, { target: { value: 'Secret123' } });
    fireEvent.change(confirms[confirms.length - 1]!, { target: { value: 'Secret123' } });
    fireEvent.change(screen.getAllByLabelText(/Question de sécurité/).at(-1)!, { target: { value: 'school' } });
    fireEvent.change(screen.getAllByLabelText('Réponse *').at(-1)!, { target: { value: 'Jules' } });
    fireEvent.click(screen.getAllByRole('checkbox', { name: /conditions générales/ }).at(-1)!);
    fireEvent.click(screen.getAllByRole('button', { name: 'Créer mon compte' }).at(-1)!);
    expect(await screen.findByText('Email déjà utilisé')).toBeInTheDocument();

    vi.mocked(fetch).mockResolvedValueOnce({ ok: false, json: async () => ({}) } as Response);
    fireEvent.click(screen.getAllByRole('button', { name: 'Créer mon compte' }).at(-1)!);
    expect(await screen.findByText("Erreur lors de l'inscription")).toBeInTheDocument();

    vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Créer mon compte' }).at(-1)!);
    expect(await screen.findByText('Erreur réseau ou serveur')).toBeInTheDocument();
  });
});
