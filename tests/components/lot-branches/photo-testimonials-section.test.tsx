/**
 * Témoignages photo : défilement seulement si les cartes dépassent.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/image', () => ({
  default: ({ alt }: { alt: string }) => <img alt={alt} />,
}));

import { PhotoTestimonialsSection } from '@/components/features/home/PhotoTestimonialsSection';

const gaps = vi.hoisted(() => ({ column: '16px', row: '8px' }));
const realGetComputedStyle = window.getComputedStyle.bind(window);

function track() {
  return screen.getByRole('heading', { name: /Notre parcours/ }).closest('section')!.querySelector('.flex.gap-6') as HTMLElement;
}

describe('Section des témoignages photo', () => {
  beforeEach(() => {
    gaps.column = '16px';
    gaps.row = '8px';
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: String(query).includes('no-preference'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    vi.spyOn(window, 'getComputedStyle').mockImplementation((elt: Element) => {
      const style = realGetComputedStyle(elt);
      return new Proxy(style, {
        get(target, prop, receiver) {
          if (prop === 'columnGap') return gaps.column;
          if (prop === 'gap') return gaps.row;
          const value = Reflect.get(target, prop, receiver);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    });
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

  it('aligne les photos sans flèches quand tout est visible', () => {
    render(<PhotoTestimonialsSection />);
    expect(screen.getByText('Témoignages en images')).toBeInTheDocument();
    expect(screen.getByText('Cabinet dentaire partenaire')).toBeInTheDocument();
    expect(screen.getByText('Salle de radiologie, Douala')).toBeInTheDocument();
    expect(screen.getByText('Soin dans une clinique partenaire')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Photos suivantes' })).not.toBeInTheDocument();
    expect(track().className).toContain('justify-center');
  });

  it('fait défiler d’une carte et rend le focus à la flèche active', () => {
    render(<PhotoTestimonialsSection />);
    const row = track();
    Object.defineProperty(row, 'scrollWidth', { configurable: true, value: 2000 });
    Object.defineProperty(row, 'clientWidth', { configurable: true, value: 400 });
    Object.defineProperty(row, 'scrollLeft', { configurable: true, writable: true, value: 100 });
    const card = row.firstElementChild as HTMLElement;
    Object.defineProperty(card, 'offsetWidth', { configurable: true, value: 320 });
    row.scrollBy = vi.fn();
    fireEvent.scroll(row);

    const previous = screen.getByRole('button', { name: 'Photos précédentes' });
    const next = screen.getByRole('button', { name: 'Photos suivantes' });
    expect(previous).toBeEnabled();
    expect(next).toBeEnabled();
    expect(row).toHaveAttribute('aria-label', 'Photos du parcours');

    fireEvent.click(next);
    expect(row.scrollBy).toHaveBeenCalledWith({ left: 336, behavior: 'smooth' });

    window.matchMedia = vi.fn().mockImplementation(() => ({
      matches: false,
      media: '',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    gaps.column = '';
    fireEvent.click(previous);
    expect(row.scrollBy).toHaveBeenCalledWith({ left: -328, behavior: 'auto' });

    gaps.column = 'normal';
    gaps.row = 'normal';
    fireEvent.click(next);
    expect(row.scrollBy).toHaveBeenCalledWith({ left: 320, behavior: 'auto' });

    previous.focus();
    Object.defineProperty(row, 'scrollLeft', { configurable: true, writable: true, value: 0 });
    fireEvent.scroll(row);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Photos suivantes' }));

    screen.getByRole('button', { name: 'Photos suivantes' }).focus();
    Object.defineProperty(row, 'scrollLeft', { configurable: true, writable: true, value: 1700 });
    fireEvent.scroll(row);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Photos précédentes' }));
  });
});
