// @vitest-environment node
/**
 * Mappers utilisateur et réservation : replis des champs absents, dates et statuts hérités.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { bookingMapper, mapBookingToResponse } from '@/lib/mappers/booking.mapper';
import { mapUserToResponse, userMapper } from '@/lib/mappers/user.mapper';

const NOW = new Date('2026-12-13T12:00:00.000Z');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('mapUserToResponse', () => {
  it('remplit les valeurs par défaut pour un document vide', () => {
    expect(mapUserToResponse({} as never)).toEqual({
      id: '',
      email: '',
      name: '',
      firstName: '',
      lastName: '',
      phone: '',
      company: '',
      address: '',
      roles: ['CUSTOMER'],
      status: 'PENDING',
      avatar: { image: '', name: '' },
      oauth: { google: { linked: false }, facebook: { linked: false } },
      specialty: '',
      recommended: false,
      providerInfo: {},
      preferences: {
        language: 'fr',
        timezone: 'Europe/Paris',
        notifications: true,
        emailNotifications: true,
        smsNotifications: false,
      },
      dateOfBirth: null,
      countryOfResidence: '',
      targetCountry: '',
      targetCity: '',
      monthlyBudget: '',
      marketingConsent: false,
      kycConsent: false,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
  });

  it('reprend un document complet', () => {
    const response = mapUserToResponse({
      _id: { toString: () => 'u1' },
      email: 'awa@d.fr',
      firstName: 'Awa',
      lastName: 'Diallo',
      avatar: 'https://img/awa.png',
      oauth: { google: { linked: true } },
      preferences: {
        language: 'en',
        timezone: 'Africa/Dakar',
        notifications: false,
        emailNotifications: false,
        smsNotifications: true,
        notificationEmailByType: { booking: false },
      },
      dateOfBirth: new Date('1990-05-01T00:00:00.000Z'),
      monthlyBudget: 300,
      recommended: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: { toISOString: () => '2026-02-01T00:00:00.000Z' },
    } as never);

    expect(response).toMatchObject({
      id: 'u1',
      name: 'Awa Diallo',
      avatar: { image: 'https://img/awa.png', name: '' },
      oauth: { google: { linked: true }, facebook: { linked: false, providerAccountId: 'facebook-pierre' } },
      preferences: {
        language: 'en',
        timezone: 'Africa/Dakar',
        notifications: false,
        emailNotifications: false,
        smsNotifications: true,
        notificationEmailByType: { booking: false },
      },
      dateOfBirth: '1990-05-01T00:00:00.000Z',
      monthlyBudget: '300',
      recommended: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    });
  });

  it('gère un avatar objet, des préférences partielles et des dates numériques', () => {
    const response = mapUserToResponse({
      id: 'u2',
      name: 'Bill',
      avatar: { image: '' },
      preferences: {},
      createdAt: Date.UTC(2026, 0, 2),
      updatedAt: 'invalide',
    } as never);
    expect(response.avatar).toEqual({ image: '', name: 'Bill' });
    expect(response.preferences).toMatchObject({ language: 'fr', timezone: 'Europe/Paris', notifications: true });
    expect(response.createdAt).toBe('2026-01-02T00:00:00.000Z');
    expect(response.updatedAt).toBe('invalide');

    const named = mapUserToResponse({ name: 'Bill', avatar: { image: 'x', name: 'B.' } } as never);
    expect(named.avatar).toEqual({ image: 'x', name: 'B.' });
    expect(mapUserToResponse({ name: 'Bill' } as never).avatar).toEqual({ image: '', name: 'Bill' });
  });

  it('retombe sur la date courante si la date est invalide', () => {
    expect(mapUserToResponse({ createdAt: Number.NaN, updatedAt: 0 } as never).createdAt).toBe(NOW.toISOString());
  });

  it('expose map et mapMany sur l’instance', () => {
    expect(userMapper.map({ id: 'u1' } as never).id).toBe('u1');
    expect(userMapper.mapMany([{ id: 'a' }, { id: 'b' }] as never).map((u) => u.id)).toEqual(['a', 'b']);
  });
});

describe('mapBookingToResponse', () => {
  it('remplit les valeurs par défaut pour un document vide', () => {
    expect(mapBookingToResponse({})).toEqual({
      id: '',
      _id: '',
      reservationNumber: '',
      requesterId: '',
      providerId: '',
      serviceId: '',
      serviceType: 'HEALTH',
      status: 'PENDING',
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
  });

  it('convertit les statuts hérités', () => {
    const cases: Array<[string, string]> = [
      ['draft', 'DRAFT'],
      ['PENDING', 'PENDING'],
      ['confirmed', 'CONFIRMED'],
      ['in_progress', 'CONFIRMED'],
      ['cancelled', 'CANCELLED'],
      ['finished', 'FINISHED'],
      ['COMPLETED', 'FINISHED'],
      ['no_show', 'CANCELLED'],
      ['inconnu', 'PENDING'],
    ];
    for (const [status, expected] of cases) {
      expect(mapBookingToResponse({ status }).status).toBe(expected);
    }
  });

  it('reprend les champs optionnels, le bénéficiaire et le service choisi', () => {
    const response = mapBookingToResponse({
      _id: { toString: () => 'b1' },
      userId: 'u1',
      serviceType: 'BTP',
      appointmentDate: new Date('2026-12-20T09:00:00.000Z'),
      timeslot: '09:00',
      consultationMode: 'video',
      beneficiary: { firstName: 'Mama', email: 'mama@d.fr' },
      metadata: { source: 'web' },
      selectedService: { name: 'Devis' },
      createdAt: Date.UTC(2026, 0, 1) as never,
    });
    expect(response).toMatchObject({
      id: 'b1',
      _id: 'b1',
      requesterId: 'u1',
      appointmentDate: '2026-12-20T09:00:00.000Z',
      timeslot: '09:00',
      consultationMode: 'video',
      recipient: { firstName: 'Mama', lastName: '', phone: '', email: 'mama@d.fr' },
      beneficiary: { firstName: 'Mama', lastName: '', phone: '', email: 'mama@d.fr' },
      metadata: { source: 'web' },
      selectedService: { name: 'Devis', type: 'construction' },
      createdAt: '2026-01-01T00:00:00.000Z',
    });

    const withRecipient = mapBookingToResponse({
      id: 'b2',
      serviceType: 'EDUCATION',
      recipient: { lastName: 'Sow', phone: '+221' },
      selectedService: { name: 'Cours', type: 'health' },
    });
    expect(withRecipient.recipient).toEqual({ firstName: '', lastName: 'Sow', phone: '+221' });
    expect(withRecipient.beneficiary).toBeUndefined();
    expect(withRecipient.selectedService?.type).toBe('health');
    expect(mapBookingToResponse({ serviceType: 'EDUCATION', selectedService: { name: 'Cours' } }).selectedService?.type).toBe('education');
    expect(mapBookingToResponse({ selectedService: { name: 'Bilan' } }).selectedService?.type).toBe('health');
    expect(mapBookingToResponse({ selectedService: {} }).selectedService).toBeUndefined();
  });

  it('retombe sur la date courante si la date est invalide', () => {
    expect(mapBookingToResponse({ createdAt: Number.NaN as never }).createdAt).toBe(NOW.toISOString());
  });

  it('expose map et mapMany sur l’instance', () => {
    expect(bookingMapper.map({ id: 'b1' }).id).toBe('b1');
    expect(bookingMapper.mapMany([{ id: 'a' }, { id: 'b' }]).map((b) => b.id)).toEqual(['a', 'b']);
  });
});
