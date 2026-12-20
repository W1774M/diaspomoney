// @vitest-environment node
/**
 * Branches du modèle AvailabilityRule (required conditionnels + mongoose.models).
 */
import { describe, expect, it } from 'vitest';
import mongoose from 'mongoose';

import AvailabilityRule from '@/models/AvailabilityRule';

describe('AvailabilityRule — branches', () => {
  it('exige startDate/endDate pour monthly et custom seulement', () => {
    const schema = AvailabilityRule.schema as unknown as {
      path: (name: string) => { options: { required?: (this: { type: string }) => boolean } };
    };
    const startFn = schema.path('startDate').options.required;
    const endFn = schema.path('endDate').options.required;

    expect(typeof startFn).toBe('function');
    expect(typeof endFn).toBe('function');
    expect(startFn!.call({ type: 'weekly' })).toBe(false);
    expect(startFn!.call({ type: 'monthly' })).toBe(true);
    expect(startFn!.call({ type: 'custom' })).toBe(true);
    expect(endFn!.call({ type: 'weekly' })).toBe(false);
    expect(endFn!.call({ type: 'monthly' })).toBe(true);
    expect(endFn!.call({ type: 'custom' })).toBe(true);
  });

  it('réutilise le modèle déjà enregistré sur mongoose.models', async () => {
    const first = AvailabilityRule;
    const reloaded = (await import('@/models/AvailabilityRule')).default;
    expect(reloaded).toBe(first);
    expect(mongoose.models['AvailabilityRule']).toBe(first);
  });
});
