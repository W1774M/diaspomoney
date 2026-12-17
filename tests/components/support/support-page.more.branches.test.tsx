/**
 * Page /support : canaux, téléphone, et erreurs d'envoi encore ouverts.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ push: vi.fn(), addNotification: vi.fn(), open: vi.fn() }));
const hrefs: string[] = [];

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: h.push, replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => '/support',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/store/notifications', () => ({
  useNotificationStore: () => ({ addNotification: h.addNotification }),
}));
vi.mock('react-international-phone', () => ({
  PhoneInput: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="Téléphone" value={value} onChange={e => onChange(e.target.value)} />
  ),
}));

import SupportPage from '@/app/support/page';

const fetchMock = vi.fn();

function fill() {
  fireEvent.change(screen.getByLabelText("Niveau d'urgence"), { target: { value: 'medium' } });
  fireEvent.change(screen.getByLabelText('Catégorie'), { target: { value: 'account_issue' } });
  fireEvent.change(screen.getByLabelText('Votre email'), { target: { value: 'awa@test.fr' } });
  fireEvent.change(screen.getByLabelText('Description détaillée'), {
    target: { value: 'Je ne peux plus me connecter à mon compte.' },
  });
}

describe('Page /support — fonctions restantes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hrefs.length = 0;
    h.open.mockReset();
    vi.stubGlobal('open', h.open);
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        origin: 'http://localhost:3000',
        assign: vi.fn(),
        reload: vi.fn(),
        set href(value: string) {
          hrefs.push(value);
        },
        get href() {
          return hrefs.at(-1) ?? 'http://localhost/support';
        },
      },
    });
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
    vi.stubGlobal('fetch', fetchMock);
  });

  it('ouvre le téléphone, l’e-mail et les rubriques d’aide', () => {
    render(<SupportPage />);
    fireEvent.click(screen.getByRole('heading', { name: 'Hotline Téléphonique' }));
    fireEvent.click(screen.getByRole('heading', { name: 'Support Email' }));
    fireEvent.click(screen.getByRole('heading', { name: "FAQ & Centre d'aide" }));
    fireEvent.click(screen.getByRole('heading', { name: 'Inscription' }));
    fireEvent.click(screen.getByRole('heading', { name: 'Services' }));
    fireEvent.click(screen.getByRole('heading', { name: 'Paiements' }));
    fireEvent.click(screen.getByRole('heading', { name: 'Prestataires' }));

    expect(h.open).toHaveBeenCalledWith('tel:+33651276570');
    expect(h.open).toHaveBeenCalledWith(expect.stringContaining('mailto:'));
    expect(hrefs).toEqual([
      '/faq',
      '/faq#inscription',
      '/faq#services',
      '/faq#paiements',
      '/faq#prestataires',
    ]);
  });

  it('joint un téléphone assez long, ignore un numéro trop court, et encaisse les pannes', async () => {
    const pending: Array<(value: Response) => void> = [];
    fetchMock.mockImplementation(
      () =>
        new Promise(resolve => {
          pending.push(resolve);
        }),
    );
    const view = render(<SupportPage />);
    fill();
    fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '+33 6 12 34 56 78' } });
    const form = screen.getByRole('button', { name: /Envoyer ma demande/ }).closest('form')!;
    fireEvent.submit(form);
    await screen.findByText('Envoi en cours...');
    fireEvent.submit(form);
    expect(pending).toHaveLength(1);
    const ok = {
      ok: true,
      json: async () => ({ success: true }),
    } as Response;
    pending.forEach(resolve => resolve(ok));
    await waitFor(() => expect(h.addNotification).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' })));
    const sent = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(sent.userPhone).toBe('+33 6 12 34 56 78');
    view.unmount();

    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ success: true }) });
    render(<SupportPage />);
    fill();
    fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '12' } });
    fireEvent.submit(screen.getByRole('button', { name: /Envoyer ma demande/ }).closest('form')!);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const short = JSON.parse(String(fetchMock.mock.calls.at(-1)?.[1]?.body));
    expect(short.userPhone).toBeUndefined();

    fetchMock.mockResolvedValueOnce({
      ok: false,
      json: async () => {
        throw new Error('pas du json');
      },
    });
    fill();
    fireEvent.submit(screen.getAllByRole('button', { name: /Envoyer ma demande/ })[0]!.closest('form')!);
    await waitFor(() =>
      expect(h.addNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'error',
          message: "Erreur lors de l'envoi. Veuillez réessayer.",
        }),
      ),
    );

    fetchMock.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: 'Service indisponible' }),
    });
    fireEvent.submit(screen.getAllByRole('button', { name: /Envoyer ma demande/ })[0]!.closest('form')!);
    await waitFor(() =>
      expect(h.addNotification).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'error', message: 'Service indisponible' }),
      ),
    );

    fetchMock.mockRejectedValueOnce('coupure');
    fireEvent.submit(screen.getAllByRole('button', { name: /Envoyer ma demande/ })[0]!.closest('form')!);
    await waitFor(() =>
      expect(h.addNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'error',
          message: "Erreur lors de l'envoi. Veuillez réessayer.",
        }),
      ),
    );
  });
});
