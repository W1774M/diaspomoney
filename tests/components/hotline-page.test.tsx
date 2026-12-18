/**
 * Hotline : chat, téléphone, email et raccourcis FAQ.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({
  push: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
}));

import HotlinePage from '@/app/hotline/page';
import { LEGAL_ENTITY } from '@/lib/legal/company';

describe('Page hotline', () => {
  beforeEach(() => {
    nav.push.mockReset();
    vi.spyOn(window, 'open').mockImplementation(() => null);
  });

  it('ouvre le chat, le téléphone et l’email', () => {
    render(<HotlinePage />);
    expect(screen.getByRole('heading', { name: 'Hotline DiaspoMoney' })).toBeInTheDocument();
    expect(screen.getAllByText(LEGAL_ENTITY.email).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /Chat Urgence/ }));
    fireEvent.click(screen.getByRole('button', { name: /Démarrer le chat/ }));
    fireEvent.click(screen.getByTitle('Chat en direct avec DiaspoMoney'));
    expect(nav.push).toHaveBeenCalledWith('/dashboard/messaging/support');
    expect(nav.push).toHaveBeenCalledTimes(3);

    fireEvent.click(screen.getByRole('button', { name: /Appeler maintenant/ }));
    expect(window.open).toHaveBeenCalledWith('tel:+33651276570');

    fireEvent.click(screen.getByRole('button', { name: /Envoyer un email/ }));
    expect(window.open).toHaveBeenCalledWith(
      expect.stringContaining(`mailto:${LEGAL_ENTITY.email}?subject=`),
    );
  });

  it('navigue vers les ancres FAQ', () => {
    const hrefs: string[] = [];
    const descriptor = Object.getOwnPropertyDescriptor(window, 'location');
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        ...window.location,
        set href(value: string) {
          hrefs.push(value);
        },
        get href() {
          return hrefs.at(-1) ?? '';
        },
      },
    });

    render(<HotlinePage />);
    fireEvent.click(screen.getByText('Inscription').closest('div.cursor-pointer')!);
    fireEvent.click(screen.getByText('Services').closest('div.cursor-pointer')!);
    fireEvent.click(screen.getByText('Paiements').closest('div.cursor-pointer')!);
    fireEvent.click(screen.getByText('Prestataires').closest('div.cursor-pointer')!);

    expect(hrefs).toEqual([
      '/faq#inscription',
      '/faq#services',
      '/faq#paiements',
      '/faq#prestataires',
    ]);

    if (descriptor) Object.defineProperty(window, 'location', descriptor);
  });
});
