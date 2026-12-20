/**
 * Inscription simplifiée post-paiement : bandeau et activation du bouton.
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
  country: 'Sénégal',
  address1: '12 rue Test',
  postalCode: '10000',
  city: 'Dakar',
};

describe('SimplifiedRegisterForm', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    push.mockReset();
    addSuccess.mockReset();
    localStorage.clear();
    localStorage.setItem('bookingData', JSON.stringify(BOOKING));
  });

  it('affiche le bandeau paiement réussi et désactive l’envoi', () => {
    render(<SimplifiedRegisterForm />);
    expect(screen.getByText(/Paiement réussi/)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /Finalisez votre inscription/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Créer mon compte/ })).toBeDisabled();
  });

  it('active le bouton après saisie sécurité et envoie l’inscription', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({ error: 'Email pris' }),
    } as Response);
    render(<SimplifiedRegisterForm />);

    fireEvent.change(document.getElementById('simplified-register-form-password')!, {
      target: { value: 'Secret!123' },
    });
    fireEvent.change(
      document.getElementById('simplified-register-form-confirm-password')!,
      { target: { value: 'Secret!123' } },
    );
    fireEvent.change(
      document.getElementById('simplified-register-form-security-question')!,
      { target: { value: 'pet' } },
    );
    fireEvent.change(
      document.getElementById('simplified-register-form-security-answer')!,
      { target: { value: 'Mimi' } },
    );
    fireEvent.click(screen.getAllByRole('checkbox')[0]!);

    const submit = screen.getByRole('button', { name: /Créer mon compte/ });
    await waitFor(() => expect(submit).not.toBeDisabled());
    fireEvent.click(submit);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(String(fetchMock.mock.calls[0]![1]?.body)).toContain(
      '"isSimplifiedRegistration":true',
    );
    await waitFor(() => expect(screen.getByText('Email pris')).toBeInTheDocument());
  });
});
