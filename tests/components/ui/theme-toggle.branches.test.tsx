/**
 * Bascule de thème : valeur system au montage, puis light et dark au clic.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('framer-motion', () => ({
  motion: {
    div: ({
      animate,
      children,
      className,
    }: {
      animate?: { scale?: number; rotate?: number };
      children?: ReactNode;
      className?: string;
    }) => (
      <div
        data-scale={animate?.scale}
        data-rotate={animate?.rotate}
        className={className}
      >
        {children}
      </div>
    ),
  },
}));

import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useSimpleStore } from '@/store/simple-store';

function icons() {
  const nodes = document.querySelectorAll<HTMLElement>('[data-scale]');
  const moon = nodes[0];
  const sun = nodes[1];
  if (!moon || !sun) {
    throw new Error('icônes de thème introuvables');
  }
  return { moon, sun };
}

describe('ThemeToggle — branches restantes', () => {
  beforeEach(() => {
    useSimpleStore.setState({ theme: 'system' });
  });

  afterEach(() => {
    useSimpleStore.setState({ theme: 'system' });
  });

  it('démarre sur system, puis alterne light et dark', () => {
    render(<ThemeToggle />);
    const button = screen.getByRole('button', { name: 'Changer le thème' });

    expect(useSimpleStore.getState().theme).toBe('system');
    expect(icons().moon.dataset['scale']).toBe('0');
    expect(icons().moon.dataset['rotate']).toBe('180');
    expect(icons().sun.dataset['scale']).toBe('0');
    expect(icons().sun.dataset['rotate']).toBe('-180');

    fireEvent.click(button);
    expect(useSimpleStore.getState().theme).toBe('light');
    expect(icons().moon.dataset['scale']).toBe('0');
    expect(icons().moon.dataset['rotate']).toBe('180');
    expect(icons().sun.dataset['scale']).toBe('1');
    expect(icons().sun.dataset['rotate']).toBe('0');

    fireEvent.click(button);
    expect(useSimpleStore.getState().theme).toBe('dark');
    expect(icons().moon.dataset['scale']).toBe('1');
    expect(icons().moon.dataset['rotate']).toBe('0');
    expect(icons().sun.dataset['scale']).toBe('0');
    expect(icons().sun.dataset['rotate']).toBe('-180');

    fireEvent.click(button);
    expect(useSimpleStore.getState().theme).toBe('light');
  });
});
