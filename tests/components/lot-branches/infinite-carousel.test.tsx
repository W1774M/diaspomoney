/**
 * Carrousel des partenaires : vide, erreur, défilement et détail.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const motion = vi.hoisted(() => ({ reduce: false }));

vi.mock('@/components/common/ExternalImage', () => ({
  default: ({ alt }: { alt?: string }) => <img alt={alt || ''} />,
}));
vi.mock('@/components/ui/NativeModal', () => ({
  NativeModal: ({
    open,
    children,
  }: {
    open: boolean;
    children: ReactNode;
  }) => (open ? <div role="dialog">{children}</div> : null),
}));

import { InfiniteCarousel } from '@/components/features/partners/InfiniteCarousel';

const fetchMock = vi.mocked(global.fetch);

function partner(partial: Record<string, unknown>) {
  return {
    id: 'p1',
    name: 'Clinique Nord',
    logo: '/logo.png',
    description: 'Soins généraux',
    website: 'https://nord.example',
    category: 'Santé',
    services: ['Radio', 'Dentaire'],
    location: 'Dakar',
    established: '1998',
    ...partial,
  };
}

function armScroller(scrollLeft: number) {
  const scroller = document.querySelector('ul');
  if (!scroller) return null;
  Object.defineProperty(scroller, 'scrollWidth', { configurable: true, value: 900 });
  Object.defineProperty(scroller, 'clientWidth', { configurable: true, value: 300 });
  Object.defineProperty(scroller, 'scrollLeft', { configurable: true, writable: true, value: scrollLeft });
  scroller.scrollBy = vi.fn();
  fireEvent.scroll(scroller);
  return scroller;
}

describe('Carrousel des partenaires', () => {
  beforeEach(() => {
    motion.reduce = false;
    fetchMock.mockReset();
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: motion.reduce && String(query).includes('reduce'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    class ResizeObserverStub {
      constructor(private cb: ResizeObserverCallback) {}
      observe() {
        this.cb([], this as unknown as ResizeObserver);
      }
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  });

  it('affiche l’état vide après une réponse sans partenaire', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({}),
    } as Response);
    const first = render(<InfiniteCarousel />);
    expect(await screen.findByRole('heading', { name: 'Aucun partenaire disponible' })).toBeInTheDocument();
    first.unmount();

    fetchMock.mockResolvedValueOnce({ ok: false } as Response);
    const second = render(<InfiniteCarousel />);
    expect(await screen.findByText(/seront bientôt disponibles/)).toBeInTheDocument();
    second.unmount();

    fetchMock.mockRejectedValueOnce(new Error('réseau'));
    render(<InfiniteCarousel />);
    expect(await screen.findByRole('heading', { name: 'Aucun partenaire disponible' })).toBeInTheDocument();
  });

  it('ignore une réponse arrivée après le démontage', async () => {
    let resolveFetch: (value: Response) => void = () => {};
    fetchMock.mockReturnValue(new Promise((resolve) => {
      resolveFetch = resolve as (value: Response) => void;
    }));
    const view = render(<InfiniteCarousel />);
    expect(screen.getByRole('region', { name: 'Nos partenaires' })).toBeInTheDocument();
    view.unmount();
    await resolveFetch({
      ok: true,
      json: async () => ({ partners: [partner({})] }),
    } as Response);
  });

  it('fait défiler les cartes et ouvre le détail', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        partners: [
          partner({}),
          partner({
            id: 'p2',
            name: 'Atelier Sud',
            category: 'BTP',
            services: [],
            location: '',
            established: '',
            website: '',
            description: 'Chantiers',
          }),
        ],
      }),
    } as Response);

    const view = render(<InfiniteCarousel />);
    expect(await screen.findByRole('button', { name: 'Clinique Nord' })).toBeInTheDocument();
    expect(screen.getByRole('listitem', { name: '1 sur 2' })).toBeInTheDocument();

    const scroller = armScroller(120);
    expect(await screen.findByRole('button', { name: 'Partenaires suivants' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Partenaires précédents' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Partenaires suivants' }));
    expect(scroller?.scrollBy).toHaveBeenCalledWith({ left: 300, behavior: 'smooth' });

    motion.reduce = true;
    fireEvent.click(screen.getByRole('button', { name: 'Partenaires précédents' }));
    expect(scroller?.scrollBy).toHaveBeenCalledWith({ left: -300, behavior: 'auto' });

    const previous = screen.getByRole('button', { name: 'Partenaires précédents' });
    previous.focus();
    armScroller(0);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Partenaires suivants' })));

    const next = screen.getByRole('button', { name: 'Partenaires suivants' });
    next.focus();
    armScroller(880);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Partenaires précédents' })));

    fireEvent.click(screen.getByRole('button', { name: 'Clinique Nord' }));
    const detail = screen.getByRole('dialog');
    expect(within(detail).getByText('Soins généraux')).toBeInTheDocument();
    expect(within(detail).getByText('Radio')).toBeInTheDocument();
    expect(within(detail).getByText('Dakar')).toBeInTheDocument();
    expect(within(detail).getByText('1998')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Visiter le site/ })).toHaveAttribute('href', 'https://nord.example');
    fireEvent.click(screen.getByRole('button', { name: 'Fermer le détail du partenaire' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Atelier Sud' }));
    expect(screen.getByText('Chantiers')).toBeInTheDocument();
    expect(screen.queryByText('Services')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Visiter le site/ })).not.toBeInTheDocument();
    view.unmount();
  });
});
