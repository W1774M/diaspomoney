/**
 * Branches restantes : état de diffusion, dates absentes, lien et message de bandeau.
 */
import { describe, expect, it } from 'vitest';

import {
  BannerMessageCreateSchema,
  pickCurrentAnnouncement,
  scheduleState,
  type HomeAnnouncement,
} from '@/lib/home-content';

const now = Date.parse('2026-06-15T12:00:00.000Z');

describe('scheduleState', () => {
  const item = { isActive: true, startsAt: null as string | null, endsAt: null as string | null };

  it('distingue inactif, planifié, en cours et expiré', () => {
    expect(scheduleState({ ...item, isActive: false }, now)).toBe('inactive');
    expect(scheduleState(item, now)).toBe('live');
    expect(scheduleState({ ...item, startsAt: '2026-06-16T00:00:00.000Z' }, now)).toBe('scheduled');
    expect(scheduleState({ ...item, startsAt: '2026-06-01T00:00:00.000Z' }, now)).toBe('live');
    expect(
      scheduleState(
        { ...item, startsAt: '2026-06-01T00:00:00.000Z', endsAt: '2026-06-10T00:00:00.000Z' },
        now,
      ),
    ).toBe('expired');
    expect(scheduleState({ ...item, endsAt: '2026-06-20T00:00:00.000Z' }, now)).toBe('live');
  });
});

describe('pickCurrentAnnouncement — dates manquantes', () => {
  function make(
    id: string,
    extra: Partial<HomeAnnouncement> & { createdAt?: string | null },
  ): HomeAnnouncement & { createdAt?: string | null } {
    return {
      id,
      title: id,
      message: '',
      imageUrl: '/a.png',
      imageAlt: id,
      href: '',
      ctaLabel: '',
      frequencyHours: 1,
      version: id,
      isActive: true,
      startsAt: null,
      endsAt: null,
      ...extra,
    };
  }

  it('retombe sur createdAt, puis sur zéro si aucune date n’est lisible', () => {
    const result = pickCurrentAnnouncement(
      [
        make('vide', { startsAt: null, createdAt: null }),
        make('created', { startsAt: null, createdAt: '2026-06-12T00:00:00.000Z' }),
      ],
      now,
    );
    expect(result?.id).toBe('created');
  });
});

describe('BannerMessageCreateSchema — branches restantes', () => {
  const start = '2026-06-01T00:00:00.000Z';
  const end = '2026-06-20T00:00:00.000Z';

  it('accepte un lien vide ou interne et refuse un lien dangereux', () => {
    expect(BannerMessageCreateSchema.safeParse({ textBefore: 'Promo', linkHref: '' }).success).toBe(true);
    expect(BannerMessageCreateSchema.safeParse({ textBefore: 'Promo', linkHref: '/services' }).success).toBe(true);
    expect(
      BannerMessageCreateSchema.safeParse({ textBefore: 'Promo', linkHref: 'javascript:alert(1)' }).success,
    ).toBe(false);
  });

  it('accepte le texte après ou le seul libellé, et refuse un message vide', () => {
    expect(BannerMessageCreateSchema.safeParse({ textAfter: 'Après' }).success).toBe(true);
    expect(
      BannerMessageCreateSchema.safeParse({ linkType: 'announcement', linkLabel: 'Voir' }).success,
    ).toBe(true);
    expect(BannerMessageCreateSchema.safeParse({}).success).toBe(false);
  });

  it('compare les dates de diffusion', () => {
    expect(BannerMessageCreateSchema.safeParse({ textBefore: 'Promo', startsAt: start }).success).toBe(true);
    expect(BannerMessageCreateSchema.safeParse({ textBefore: 'Promo', endsAt: end }).success).toBe(true);
    expect(
      BannerMessageCreateSchema.safeParse({ textBefore: 'Promo', startsAt: start, endsAt: end }).success,
    ).toBe(true);
    expect(
      BannerMessageCreateSchema.safeParse({ textBefore: 'Promo', startsAt: end, endsAt: start }).success,
    ).toBe(false);
  });
});
