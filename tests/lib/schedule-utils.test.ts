import { describe, expect, it } from 'vitest';
import {
  daySlotsToRules,
  rulesToDaySlots,
  sortOverrides,
  summarizeRules,
} from '@/components/availabilities/schedule-utils';

describe('schedule-utils', () => {
  it('round-trip rules ↔ daySlots', () => {
    const rules = [
      { days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00' },
      { days: [1], start: '18:00', end: '20:00' },
    ];
    const slots = rulesToDaySlots(rules);
    expect(slots[1]).toEqual([
      { start: '09:00', end: '17:00' },
      { start: '18:00', end: '20:00' },
    ]);
    expect(slots[0]).toEqual([]);
    const back = daySlotsToRules(slots);
    expect(back).toContainEqual({
      days: [1, 2, 3, 4, 5],
      start: '09:00',
      end: '17:00',
    });
    expect(back).toContainEqual({ days: [1], start: '18:00', end: '20:00' });
  });

  it('ignore les jours hors plage et tolère des slots absents', () => {
    const slots = rulesToDaySlots([
      { days: [-1, 7, 2], start: '08:00', end: '09:00' },
    ]);
    expect(slots[2]).toEqual([{ start: '08:00', end: '09:00' }]);
    expect(slots[0]).toEqual([]);

    const sparse = { 2: [{ start: '10:00', end: '11:00' }] } as Record<
      number,
      { start: string; end: string }[]
    >;
    expect(daySlotsToRules(sparse)).toEqual([
      { days: [2], start: '10:00', end: '11:00' },
    ]);
  });

  it('summarizeRules produit un résumé lisible', () => {
    const summary = summarizeRules([
      { days: [1, 2], start: '09:00', end: '12:00' },
    ]);
    expect(summary).toContain('Lun');
    expect(summary).toContain('09:00');
  });

  it('résume une liste vide et des jours sans créneau', () => {
    expect(summarizeRules([])).toBe('Aucun créneau');
    expect(
      summarizeRules([{ days: [0], start: '09:00', end: '10:00' }]),
    ).toContain('Dim');
    expect(
      summarizeRules([{ days: [-1, 99], start: '09:00', end: '10:00' }]),
    ).toBe('Aucun créneau');
  });

  it('trie les overrides par date', () => {
    expect(
      sortOverrides([
        { date: '2026-03-02', ranges: [] },
        { date: '2026-03-01', ranges: [{ start: '09:00', end: '10:00' }] },
      ]),
    ).toEqual([
      { date: '2026-03-01', ranges: [{ start: '09:00', end: '10:00' }] },
      { date: '2026-03-02', ranges: [] },
    ]);
  });
});
