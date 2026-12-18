/**
 * Branches restantes des rendez-vous santé.
 */
import { describe, expect, it } from 'vitest';
import type { BookingResponse } from '@/lib/mappers/booking.mapper';
import {
  appointmentTime,
  buildPatients,
  consultationModeLabel,
  getPatient,
  matchesPatientQuery,
  splitAppointments,
} from '@/lib/provider-health/appointments';

const NOW = new Date(2026, 10, 26, 12, 0, 0);
const at = (day: number, hour = 10) => new Date(2026, 10, day, hour, 0, 0).toISOString();

let seq = 0;
const booking = (over: Record<string, unknown> = {}) =>
  ({
    id: `b${++seq}`,
    status: 'CONFIRMED',
    recipient: { firstName: 'Awa', lastName: 'Diallo', phone: '+221 77 000 00 00' },
    ...over,
  }) as unknown as BookingResponse;

describe('rendez-vous santé — branches restantes', () => {
  it('complète une identité partielle et ignore une date illisible', () => {
    const phoneOnly = getPatient(
      booking({ recipient: { firstName: '   ', lastName: undefined, phone: ' 77 00 ', email: '   ' } }),
    );
    expect(phoneOnly?.fullName).toBe('77 00');
    expect(phoneOnly?.email).toBeUndefined();

    const named = getPatient(
      booking({
        recipient: undefined,
        beneficiary: { firstName: undefined, lastName: 'Ba', phone: undefined, email: 'ba@x.fr' },
      }),
    );
    expect(named?.fullName).toBe('Ba');
    expect(named?.email).toBe('ba@x.fr');

    expect(appointmentTime(booking({ appointmentDate: 'pas-une-date' }))).toBeNull();
    expect(appointmentTime(booking({ appointmentDate: at(26) }))).not.toBeNull();
  });

  it('range un rendez-vous inactif sans date parmi les passés', () => {
    const undatedCancelled = booking({ appointmentDate: undefined, status: 'CANCELLED' });
    const futureFinished = booking({ appointmentDate: at(30), status: 'FINISHED' });
    const { upcoming, past } = splitAppointments([undatedCancelled, futureFinished], NOW);
    expect(upcoming).toEqual([]);
    expect(past.map((item) => item.id)).toEqual([futureFinished.id, undatedCancelled.id]);
  });

  it('complète l’e-mail, ignore une visite plus ancienne et un prochain rendez-vous plus lointain', () => {
    const awa = { firstName: 'Awa', lastName: 'Diallo', phone: '+221770000000' };
    const patients = buildPatients(
      [
        booking({ recipient: awa, appointmentDate: at(20), status: 'FINISHED' }),
        booking({ recipient: { ...awa, email: 'awa@x.fr' }, appointmentDate: at(10), status: 'FINISHED' }),
        booking({ recipient: { ...awa, email: 'autre@x.fr' }, appointmentDate: at(29), status: 'CONFIRMED' }),
        booking({ recipient: awa, appointmentDate: at(28), status: 'PENDING' }),
        booking({ recipient: awa, appointmentDate: at(30), status: 'CONFIRMED' }),
        booking({ recipient: awa, appointmentDate: at(31), status: 'FINISHED' }),
        booking({ recipient: awa, status: 'CONFIRMED' }),
        booking({ recipient: { firstName: 'Zoé', lastName: 'Abe', phone: '1' }, appointmentDate: undefined, status: 'CANCELLED' }),
      ],
      NOW,
    );
    const patient = patients.find((item) => item.fullName === 'Awa Diallo');
    expect(patient?.email).toBe('awa@x.fr');
    expect(patient?.lastVisit).toBe(at(20));
    expect(patient?.nextAppointment).toBe(at(28));
    expect(patients.map((item) => item.fullName)[0]).toBe('Awa Diallo');
  });

  it('filtre un téléphone trop court et un e-mail absent', () => {
    const patient = getPatient(booking({ recipient: { firstName: 'Awa', lastName: 'Diallo', phone: '+221 77' } }))!;
    expect(matchesPatientQuery(patient, '77')).toBe(false);
    expect(matchesPatientQuery(patient, '22177')).toBe(true);
    expect(matchesPatientQuery(patient, 'inconnu')).toBe(false);
    const sansEmail = {
      key: patient.key,
      firstName: patient.firstName,
      lastName: patient.lastName,
      fullName: patient.fullName,
      phone: patient.phone,
    };
    expect(matchesPatientQuery(sansEmail, 'awa')).toBe(true);
  });

  it('traduit les autres modes de consultation', () => {
    expect(consultationModeLabel('telemedicine')).toBe('Téléconsultation');
    expect(consultationModeLabel('cabinet')).toBe('Au cabinet');
    expect(consultationModeLabel('HYBRID')).toBe('Hybride');
    expect(consultationModeLabel('autre')).toBeNull();
    expect(consultationModeLabel('')).toBeNull();
  });
});
