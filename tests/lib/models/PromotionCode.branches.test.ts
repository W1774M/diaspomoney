// @vitest-environment node
/**
 * Branches restantes de PromotionCode : isValid, calculateDiscount, réutilisation modèle.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';

import PromotionCode from '@/models/PromotionCode';

type PromoMethods = {
  status: string;
  validFrom: Date;
  validUntil: Date;
  maxUsage: number | null;
  usageCount: number;
  percentage: number;
  isValid: () => boolean;
  calculateDiscount: (amount: number) => number;
};

function asMethods(doc: unknown) {
  return doc as PromoMethods;
}

function promo(overrides: Partial<{
  status: string;
  validFrom: Date;
  validUntil: Date;
  maxUsage: number | null;
  usageCount: number;
  percentage: number;
  label: string;
}> = {}) {
  const now = Date.now();
  return asMethods(
    new PromotionCode({
      label: overrides.label ?? 'PROMO10',
      percentage: overrides.percentage ?? 10,
      validFrom: overrides.validFrom ?? new Date(now - 86_400_000),
      validUntil: overrides.validUntil ?? new Date(now + 86_400_000),
      status: overrides.status ?? 'valid',
      usageCount: overrides.usageCount ?? 0,
      maxUsage: overrides.maxUsage === undefined ? null : overrides.maxUsage,
    }),
  );
}

describe('PromotionCode — branches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('isValid selon statut, dates et plafond d’usage', () => {
    expect(promo().isValid()).toBe(true);

    expect(promo({ status: 'expired' }).isValid()).toBe(false);
    expect(promo({ status: 'invalid' }).isValid()).toBe(false);

    const future = promo({ validFrom: new Date(Date.now() + 86_400_000) });
    expect(future.isValid()).toBe(false);

    const past = promo({ validUntil: new Date(Date.now() - 1000) });
    expect(past.isValid()).toBe(false);

    expect(promo({ maxUsage: 5, usageCount: 4 }).isValid()).toBe(true);
    expect(promo({ maxUsage: 5, usageCount: 5 }).isValid()).toBe(false);
    expect(promo({ maxUsage: null, usageCount: 99 }).isValid()).toBe(true);
  });

  it('calculateDiscount renvoie 0 si invalide, sinon le pourcentage', () => {
    expect(promo({ percentage: 25 }).calculateDiscount(200)).toBe(50);
    expect(promo({ status: 'expired', percentage: 25 }).calculateDiscount(200)).toBe(0);
  });

  it('réutilise le modèle déjà compilé', async () => {
    if (mongoose.models['PromotionCode']) mongoose.deleteModel('PromotionCode');
    vi.resetModules();
    const created = await import('@/models/PromotionCode');
    expect(created.default.modelName).toBe('PromotionCode');

    vi.resetModules();
    const reused = await import('@/models/PromotionCode');
    expect(reused.default).toBe(mongoose.models['PromotionCode']);
  });
});
