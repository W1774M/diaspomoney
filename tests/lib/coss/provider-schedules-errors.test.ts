/**
 * lib/coss/provider-schedules : nom et fuseau du host, lecture, mise à jour, suppression
 * et erreurs remontées par coss.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getClient, isConfigured } = vi.hoisted(() => ({
  getClient: vi.fn(),
  isConfigured: vi.fn(),
}));

vi.mock('@/lib/coss/client', () => ({
  getCossClient: getClient,
  isCossSchedulingConfigured: isConfigured,
}));

vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));

import {
  createProviderSchedule,
  defaultWeeklyRules,
  deleteProviderSchedule,
  ensureProviderHost,
  getProviderSchedule,
  listProviderSchedules,
  providerHostUid,
  updateProviderSchedule,
} from '@/lib/coss/provider-schedules';

const raw = {
  id: 'sched_1',
  host: 'host_1',
  name: 'Matins',
  time_zone: 'Africa/Abidjan',
  is_default: false,
  rules: [{ days: [1, 3], start: '08:00', end: '12:00' }],
  overrides: [{ date: '2026-12-25', ranges: [{ start: '10:00', end: '11:00' }] }],
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-02T00:00:00.000Z',
};

const hosts = { get: vi.fn(), create: vi.fn() };
const schedules = { list: vi.fn(), create: vi.fn(), get: vi.fn(), update: vi.fn(), remove: vi.fn() };
const fail = (message?: string) => ({ data: null, error: message ? { message } : null });

beforeEach(() => {
  vi.clearAllMocks();
  isConfigured.mockReturnValue(true);
  getClient.mockReturnValue({ scheduling: { hosts, schedules } });
  hosts.get.mockResolvedValue({ data: { id: 'host_1' }, error: null });
});

describe('host coss du prestataire', () => {
  it('refuse sans configuration coss', async () => {
    isConfigured.mockReturnValue(false);
    await expect(ensureProviderHost({ id: 'u1' })).rejects.toThrow('Scheduling coss non configuré');
  });

  it.each([
    [{ id: 'u1', firstName: 'Awa', lastName: 'Diallo', name: 'ignoré' }, 'Awa Diallo'],
    [{ id: 'u1', name: '  Bill  ', email: 'b@d.fr' }, 'Bill'],
    [{ id: 'u1', email: ' b@d.fr ' }, 'b@d.fr'],
    [{ id: 'u1' }, 'Prestataire DiaspoMoney'],
  ])('nomme le host %j « %s »', async (user, name) => {
    hosts.get.mockResolvedValue(fail('absent'));
    hosts.create.mockResolvedValue({ data: { id: 'host_new' }, error: null });
    await ensureProviderHost(user);
    expect(hosts.create.mock.calls[0]?.[0]).toMatchObject({ name, time_zone: 'Europe/Paris' });
  });

  it('reprend le fuseau du prestataire et omet l’e-mail absent', async () => {
    hosts.get.mockResolvedValue(fail());
    hosts.create.mockResolvedValue({ data: { id: 'host_new' }, error: null });
    await ensureProviderHost({ id: '!!!', preferences: { timezone: ' Africa/Dakar ' } });
    const params = hosts.create.mock.calls[0]?.[0];
    expect(params).toMatchObject({ uid: 'dm_provider_unknown', time_zone: 'Africa/Dakar' });
    expect(params).not.toHaveProperty('email');
    expect(providerHostUid('x'.repeat(80))).toBe(`dm_provider_${'x'.repeat(64)}`);
  });

  it('remonte l’erreur de création du host, avec un message par défaut', async () => {
    hosts.get.mockResolvedValue(fail());
    hosts.create.mockResolvedValue(fail('quota atteint'));
    await expect(ensureProviderHost({ id: 'u1' })).rejects.toThrow('quota atteint');

    hosts.create.mockResolvedValue(fail());
    await expect(ensureProviderHost({ id: 'u1' })).rejects.toThrow('Impossible de créer le host coss');
  });
});

describe('plannings', () => {
  it('lit, met à jour et supprime un planning', async () => {
    schedules.get.mockResolvedValue({ data: raw, error: null });
    expect(await getProviderSchedule({ id: 'u1' }, 'sched_1')).toEqual({
      id: 'sched_1',
      host: 'host_1',
      name: 'Matins',
      timeZone: 'Africa/Abidjan',
      isDefault: false,
      rules: [{ days: [1, 3], start: '08:00', end: '12:00' }],
      overrides: [{ date: '2026-12-25', ranges: [{ start: '10:00', end: '11:00' }] }],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    });

    schedules.update.mockResolvedValue({ data: { ...raw, rules: null, overrides: null }, error: null });
    const updated = await updateProviderSchedule({ id: 'u1' }, 'sched_1', {
      timeZone: 'Africa/Abidjan',
      isDefault: true,
      rules: defaultWeeklyRules(),
    });
    expect(updated.rules).toEqual([]);
    expect(updated.overrides).toEqual([]);
    expect(schedules.update).toHaveBeenCalledWith('dm_provider_u1', 'sched_1', {
      time_zone: 'Africa/Abidjan',
      is_default: true,
      rules: [{ days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00' }],
    });

    schedules.remove.mockResolvedValue({ data: { id: 'sched_1' }, error: null });
    expect(await deleteProviderSchedule({ id: 'u1' }, 'sched_1')).toEqual({ id: 'sched_1', deleted: true });
  });

  it('accepte une liste vide et une plage d’exception sans créneau', async () => {
    schedules.list.mockResolvedValue({ data: { data: null }, error: null });
    expect(await listProviderSchedules({ id: 'u1' })).toEqual([]);

    schedules.get.mockResolvedValue({
      data: { ...raw, overrides: [{ date: '2026-01-01', ranges: null }] },
      error: null,
    });
    expect((await getProviderSchedule({ id: 'u1' }, 'sched_1')).overrides).toEqual([
      { date: '2026-01-01', ranges: [] },
    ]);
  });

  it.each([
    ['lister', () => listProviderSchedules({ id: 'u1' }), 'list', 'Impossible de lister les plannings'],
    ['lire', () => getProviderSchedule({ id: 'u1' }, 's'), 'get', 'Planning introuvable'],
    [
      'créer',
      () => createProviderSchedule({ id: 'u1' }, { rules: [] }),
      'create',
      'Impossible de créer le planning',
    ],
    [
      'mettre à jour',
      () => updateProviderSchedule({ id: 'u1' }, 's', { rules: [] }),
      'update',
      'Impossible de mettre à jour le planning',
    ],
    [
      'supprimer',
      () => deleteProviderSchedule({ id: 'u1' }, 's'),
      'remove',
      'Impossible de supprimer le planning (le planning par défaut ne peut pas être supprimé)',
    ],
  ] as const)('échoue à %s avec le message coss ou un message par défaut', async (_label, call, method, fallback) => {
    schedules[method].mockResolvedValueOnce(fail('coss indisponible'));
    await expect(call()).rejects.toThrow('coss indisponible');

    schedules[method].mockResolvedValueOnce(fail());
    await expect(call()).rejects.toThrow(fallback);
  });
});
