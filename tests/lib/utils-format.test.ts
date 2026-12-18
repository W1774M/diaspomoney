// @vitest-environment node
/**
 * lib/utils : formats, validation d'e-mail, textes, copie profonde, URL d'environnement.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  capitalize,
  cleanUrl,
  deepClone,
  formatCurrency,
  formatDate,
  formatDateTime,
  generateId,
  isValidEmail,
  random,
  round,
  slugify,
  truncateText,
} from '@/lib/utils';

/** Intl insère des espaces insécables : on les normalise pour comparer. */
const plain = (s: string) => s.replace(/\s/g, ' ');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('lib/utils : nombres', () => {
  it('arrondit à la précision demandée et tire un entier dans l’intervalle', () => {
    expect(round(1.23456)).toBe(1.23);
    expect(round(1.5, 0)).toBe(2);
    expect(round(2.71828, 3)).toBe(2.718);

    vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(0.9999);
    expect(random(3, 7)).toBe(3);
    expect(random(3, 7)).toBe(7);
  });

  it('formate l’euro à la française et le dollar à l’américaine', () => {
    expect(plain(formatCurrency(1234.5))).toBe('1 234,50 €');
    expect(plain(formatCurrency(10, 'XOF'))).toContain('10');
    expect(formatCurrency(1234.5, 'USD')).toBe('$1,234.50');
  });
});

describe('lib/utils : dates', () => {
  it('accepte une chaîne ou une date', () => {
    expect(formatDate('2026-03-05T12:00:00Z')).toBe('5 mars 2026');
    expect(formatDate(new Date(2026, 11, 25))).toBe('25 décembre 2026');
    const dt = formatDateTime(new Date(2026, 0, 2, 9, 7));
    expect(dt).toContain('2 janvier 2026');
    expect(dt).toContain('09:07');
    expect(formatDateTime('2026-01-02T09:07:00')).toContain('09:07');
  });

  it('génère un identifiant horodaté', () => {
    vi.spyOn(Date, 'now').mockReturnValue(36 ** 3);
    vi.spyOn(Math, 'random').mockReturnValue(0.035);
    expect(generateId()).toBe('1000-z');
  });
});

describe('lib/utils : isValidEmail', () => {
  it.each([
    ['awa@diaspo.fr', true],
    ['a.b+tag@sous.domaine.com', true],
    ['sans-arobase.fr', false],
    ['a..b@diaspo.fr', false],
    ['.awa@diaspo.fr', false],
    ['awa.@diaspo.fr', false],
    ['awa@.diaspo.fr', false],
    ['awa@diaspo', false],
    ['awa@diaspo.f', false],
  ])('%s → %s', (email, expected) => {
    expect(isValidEmail(email)).toBe(expected);
  });
});

describe('lib/utils : textes', () => {
  it('tronque, met une capitale et produit un slug', () => {
    expect(truncateText('bonjour', 0)).toBe('...');
    expect(truncateText('bonjour', 10)).toBe('bonjour');
    expect(truncateText('bonjour', 3)).toBe('bon...');

    expect(capitalize('')).toBe('');
    expect(capitalize('dAKAR')).toBe('Dakar');

    expect(slugify('  Santé & Bien-être_2026 !  ')).toBe('sant-bien-tre-2026');
    expect(slugify('--a  b--')).toBe('a-b');
  });

  it('nettoie une URL d’environnement entre guillemets', () => {
    expect(cleanUrl(undefined)).toBe('http://localhost:3000');
    expect(cleanUrl('')).toBe('http://localhost:3000');
    expect(cleanUrl(' "https://dev.diaspomoney.fr" ')).toBe('https://dev.diaspomoney.fr');
    expect(cleanUrl("'https://rct.diaspomoney.fr'")).toBe('https://rct.diaspomoney.fr');
  });
});

describe('lib/utils : deepClone', () => {
  it('copie primitives, dates, tableaux et objets imbriqués', () => {
    expect(deepClone(null)).toBeNull();
    expect(deepClone(42)).toBe(42);

    const date = new Date('2026-01-01');
    const clonedDate = deepClone(date);
    expect(clonedDate).not.toBe(date);
    expect(clonedDate.getTime()).toBe(date.getTime());

    const source = { a: 1, list: [{ b: 2 }], when: date };
    const copy = deepClone(source);
    expect(copy).toEqual(source);
    expect(copy.list).not.toBe(source.list);
    expect(copy.list[0]).not.toBe(source.list[0]);

    const proto = Object.create({ inherited: true }) as Record<string, unknown>;
    proto['own'] = 1;
    expect(deepClone(proto)).toEqual({ own: 1 });
  });

  it('remplace par undefined une propriété dont la copie échoue', () => {
    const hostile = {
      ok: 1,
      get boom(): unknown {
        throw new Error('lecture impossible');
      },
    };
    expect(deepClone(hostile)).toEqual({ ok: 1, boom: undefined });
  });
});
