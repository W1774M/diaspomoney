/**
 * Branches restantes des schémas de disponibilité.
 * Les raffinements sont aussi appelés directement pour les combinaisons
 * qu'un objet déjà validé par Zod ne peut plus produire.
 */
import { describe, expect, it } from 'vitest';
import {
  AvailabilityTimeSlotSchema,
  CreateAvailabilityRuleSchema,
  UpdateAvailabilityRuleSchema,
} from '@/lib/validations/availability.schema';

type Check = {
  _zod: {
    def?: { check?: string };
    check?: (payload: { value: unknown; issues: unknown[] }) => Promise<void>;
  };
};

async function runRefines(schema: unknown, value: unknown) {
  const checks = (schema as { _zod: { def: { checks?: Check[] } } })._zod.def.checks ?? [];
  for (const check of checks) {
    if (check._zod.def?.check !== 'custom' || !check._zod.check) continue;
    await check._zod.check({ value, issues: [] });
  }
}

const slot = {
  dayOfWeek: 1,
  startTime: '09:00',
  endTime: '12:00',
};

describe('schémas de disponibilité — branches', () => {
  it('accepte un créneau ordonné et refuse une fin antérieure', () => {
    expect(AvailabilityTimeSlotSchema.safeParse(slot).success).toBe(true);
    expect(AvailabilityTimeSlotSchema.safeParse({ ...slot, startTime: '18:00', endTime: '08:00' }).success).toBe(false);
    expect(AvailabilityTimeSlotSchema.safeParse({ ...slot, isActive: false, id: 's1' }).success).toBe(true);
  });

  it('exige des dates hors planning hebdomadaire et les ordonne', () => {
    expect(CreateAvailabilityRuleSchema.safeParse({ name: 'Semaine', type: 'weekly' }).success).toBe(true);
    expect(
      CreateAvailabilityRuleSchema.safeParse({ name: 'Mois', type: 'monthly' }).success,
    ).toBe(false);
    expect(
      CreateAvailabilityRuleSchema.safeParse({
        name: 'Mois',
        type: 'monthly',
        startDate: '2026-02-01',
        endDate: '2026-01-01',
      }).success,
    ).toBe(false);
    expect(
      CreateAvailabilityRuleSchema.safeParse({
        name: 'Mois',
        type: 'custom',
        startDate: '2026-01-01',
        endDate: '2026-02-01',
        timeSlots: [slot],
        timezone: 'Europe/Paris',
      }).success,
    ).toBe(true);
  });

  it('met à jour un planning seulement si les dates fournies sont cohérentes', () => {
    expect(UpdateAvailabilityRuleSchema.safeParse({}).success).toBe(true);
    expect(UpdateAvailabilityRuleSchema.safeParse({ type: 'weekly', name: 'Semaine' }).success).toBe(true);
    expect(UpdateAvailabilityRuleSchema.safeParse({ type: 'monthly' }).success).toBe(false);
    expect(
      UpdateAvailabilityRuleSchema.safeParse({
        type: 'monthly',
        startDate: '2026-03-01',
        endDate: '2026-03-02',
      }).success,
    ).toBe(true);
    expect(
      UpdateAvailabilityRuleSchema.safeParse({ startDate: '2026-05-01', endDate: '2026-04-01' }).success,
    ).toBe(false);
    expect(UpdateAvailabilityRuleSchema.safeParse({ startDate: '2026-04-01' }).success).toBe(true);
  });

  it('couvre les replis start/end et les dates partielles des raffinements', async () => {
    await runRefines(AvailabilityTimeSlotSchema, { startTime: '', start: '10:00', endTime: '', end: '11:00' });
    await runRefines(AvailabilityTimeSlotSchema, { startTime: '', start: '', endTime: '', end: '' });
    await runRefines(AvailabilityTimeSlotSchema, { startTime: '10:00', endTime: '' });
    await runRefines(AvailabilityTimeSlotSchema, { startTime: '', endTime: '09:00', end: '' });
    await runRefines(CreateAvailabilityRuleSchema, { type: 'weekly' });
    await runRefines(CreateAvailabilityRuleSchema, { type: 'monthly', startDate: '2026-01-01' });
    await runRefines(CreateAvailabilityRuleSchema, { type: 'custom', endDate: '2026-01-01' });
    await runRefines(CreateAvailabilityRuleSchema, { type: 'monthly', startDate: '2026-02-02', endDate: '2026-02-01' });
    await runRefines(CreateAvailabilityRuleSchema, { type: 'monthly' });
    await runRefines(UpdateAvailabilityRuleSchema, {});
    await runRefines(UpdateAvailabilityRuleSchema, { type: 'weekly' });
    await runRefines(UpdateAvailabilityRuleSchema, { type: 'custom' });
    await runRefines(UpdateAvailabilityRuleSchema, { type: 'custom', startDate: '2026-01-01', endDate: '2026-01-02' });
    await runRefines(UpdateAvailabilityRuleSchema, { startDate: '2026-01-01' });
    await runRefines(UpdateAvailabilityRuleSchema, { endDate: '2026-01-01' });
    await runRefines(UpdateAvailabilityRuleSchema, { startDate: '2026-03-01', endDate: '2026-01-01' });
  });
});
