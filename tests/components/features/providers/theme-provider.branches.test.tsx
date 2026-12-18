/**
 * ThemeProvider : classes light/dark/system et garde useTheme.
 */
import { render, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const themeState = vi.hoisted(() => ({
  theme: 'light' as 'light' | 'dark' | 'system',
  setTheme: vi.fn(),
}));

vi.mock('@/store/theme', () => ({
  useThemeStore: () => themeState,
}));

import { ThemeProvider, useTheme } from '@/components/features/providers/ThemeProvider';

describe('ThemeProvider', () => {
  beforeEach(() => {
    themeState.theme = 'light';
    themeState.setTheme.mockReset();
    document.documentElement.className = '';
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: String(query).includes('dark'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  });

  it('applique light, dark, puis le thème système clair ou sombre', () => {
    const { rerender } = render(
      <ThemeProvider>
        <span>enfant</span>
      </ThemeProvider>,
    );
    expect(document.documentElement.classList.contains('light')).toBe(true);
    expect(screen.getByText('enfant')).toBeInTheDocument();

    themeState.theme = 'dark';
    rerender(
      <ThemeProvider>
        <span>enfant</span>
      </ThemeProvider>,
    );
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    themeState.theme = 'system';
    rerender(
      <ThemeProvider>
        <span>enfant</span>
      </ThemeProvider>,
    );
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    window.matchMedia = vi.fn().mockImplementation(() => ({
      matches: false,
      media: '',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    themeState.theme = 'light';
    rerender(
      <ThemeProvider>
        <span>enfant</span>
      </ThemeProvider>,
    );
    themeState.theme = 'system';
    rerender(
      <ThemeProvider>
        <span>enfant</span>
      </ThemeProvider>,
    );
    expect(document.documentElement.classList.contains('light')).toBe(true);
  });

  it('expose useTheme dans le provider et lève une erreur hors contexte', () => {
    const { result } = renderHook(() => useTheme(), {
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    });
    expect(result.current.theme).toBe('light');
    expect(result.current.setTheme).toBe(themeState.setTheme);

    expect(() => renderHook(() => useTheme())).toThrow(
      'useTheme must be used within a ThemeProvider',
    );
  });
});
