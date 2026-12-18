/**
 * Inscription simplifiée : brouillon, succès popup, erreur vide et mots de passe visibles.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { push, addSuccess } = vi.hoisted(() => ({
  push: vi.fn(),
  addSuccess: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));
vi.mock('@/components/ui/Notification', () => ({
  useNotificationManager: () => ({ addSuccess, addError: vi.fn() }),
}));

import { SimplifiedRegisterForm } from '@/components/features/auth/SimplifiedRegisterForm';

const fetchMock = vi.mocked(global.fetch);

const BOOKING = {
  requester: {
    firstName: 'Awa',
    lastName: 'Diop',
    email: 'awa@example.com',
    phone: '+221770000000',
  },
  recipient: { firstName: 'Fatou', lastName: 'Diop', phone: '+221770000001' },
  address1: '12 rue Test',
  postalCode: '10000',
  city: 'Dakar',
};

function fillSecurity() {
  fireEvent.change(document.getElementById('simplified-register-form-password')!, {
    target: { value: 'Secret!123' },
  });
  fireEvent.change(document.getElementById('simplified-register-form-confirm-password')!, {
    target: { value: 'Secret!123' },
  });
  fireEvent.change(document.getElementById('simplified-register-form-security-question')!, {
    target: { value: 'pet' },
  });
  fireEvent.change(document.getElementById('simplified-register-form-security-answer')!, {
    target: { value: 'Mimi' },
  });
  fireEvent.click(screen.getAllByRole('checkbox')[0]!);
}

describe('SimplifiedRegisterForm — branches restantes', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    push.mockReset();
    addSuccess.mockReset();
    localStorage.clear();
    Object.defineProperty(window, 'opener', { configurable: true, value: null });
  });

  it('ignore un brouillon illisible et un pays absent', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    localStorage.setItem('bookingData', '{');
    const { rerender } = render(<SimplifiedRegisterForm />);
    expect(error).toHaveBeenCalled();
    error.mockRestore();

    localStorage.setItem('bookingData', JSON.stringify(BOOKING));
    rerender(<SimplifiedRegisterForm />);
    expect(screen.getByRole('button', { name: /Créer mon compte/ })).toBeDisabled();
  });

  it('affiche les mots de passe, le consentement, puis échoue sans message ou par le réseau', async () => {
    localStorage.setItem('bookingData', JSON.stringify({ ...BOOKING, country: 'Sénégal', address2: 'étage' }));
    render(<SimplifiedRegisterForm />);
    const password = document.getElementById('simplified-register-form-password') as HTMLInputElement;
    const confirm = document.getElementById('simplified-register-form-confirm-password') as HTMLInputElement;
    fireEvent.click(password.parentElement!.querySelector('button')!);
    fireEvent.click(confirm.parentElement!.querySelector('button')!);
    expect(password).toHaveAttribute('type', 'text');
    expect(confirm).toHaveAttribute('type', 'text');

    fireEvent.click(screen.getAllByRole('checkbox')[1]!);
    fillSecurity();
    const submit = screen.getByRole('button', { name: /Créer mon compte/ });
    await waitFor(() => expect(submit).toBeEnabled());

    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({}) } as Response);
    fireEvent.click(submit);
    expect(await screen.findByText(/Erreur lors de l'inscription/)).toBeInTheDocument();

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(submit);
    expect(await screen.findByText(/Erreur réseau ou serveur/)).toBeInTheDocument();
  });

  it('notifie la fenêtre parente ou redirige selon le callback', async () => {
    const postMessage = vi.fn();
    Object.defineProperty(window, 'opener', { configurable: true, value: { postMessage } });
    localStorage.setItem('bookingData', JSON.stringify({ ...BOOKING, country: 'Sénégal' }));
    const onSuccess = vi.fn();
    const first = render(<SimplifiedRegisterForm onSuccess={onSuccess} />);
    fillSecurity();
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ success: true }) } as Response);
    fireEvent.click(screen.getByRole('button', { name: /Créer mon compte/ }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(postMessage).toHaveBeenCalledWith({ type: 'REGISTRATION_SUCCESS' }, '*');
    expect(localStorage.getItem('bookingData')).toBeNull();
    first.unmount();

    Object.defineProperty(window, 'opener', { configurable: true, value: null });
    localStorage.setItem('bookingData', JSON.stringify({ ...BOOKING, country: 'Sénégal' }));
    render(<SimplifiedRegisterForm />);
    fillSecurity();
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({}) } as Response);
    fireEvent.click(screen.getByRole('button', { name: /Créer mon compte/ }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard'));
  });
});
