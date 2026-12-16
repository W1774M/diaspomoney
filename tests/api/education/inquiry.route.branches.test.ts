/**
 * Branches restantes de POST /api/education/inquiry.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import * as errorHandler from '@/lib/api/error-handler';

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  createQuote: vi.fn(),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/facades', () => ({
  quoteFacade: { createQuote: (input: Record<string, unknown>) => h.createQuote(input) },
}));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { POST } from '@/app/api/education/inquiry/route';

function post(body: unknown, headers?: Record<string, string>) {
  return POST(
    new NextRequest('http://localhost/api/education/inquiry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(headers ?? {}) },
      body: JSON.stringify(body),
    }),
  );
}

const contact = { name: 'Awa Diallo', email: 'awa@example.com' };

describe('POST /api/education/inquiry — branches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.auth.mockResolvedValue(null as never);
    h.createQuote.mockResolvedValue({ success: true, quote: { id: 'q-1' } });
  });

  it('envoie une demande minimale sans client ni champs optionnels', async () => {
    h.auth.mockResolvedValue({} as never);
    const res = await post({
      studentInfo: { firstName: 'Awa', lastName: 'Diallo' },
      contact,
    });
    expect(res.status).toBe(201);
    const arg = h.createQuote.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(arg['studentType']).toBe('SELF');
    expect(arg).not.toHaveProperty('clientId');
    expect(arg).not.toHaveProperty('academicInfo');
    expect(arg).not.toHaveProperty('preferences');
    expect(arg).not.toHaveProperty('questions');
    expect(arg).not.toHaveProperty('schoolId');
    expect(arg['contact']).toEqual(contact);
    expect(arg['studentInfo']).toEqual({ firstName: 'Awa', lastName: 'Diallo' });
  });

  it('transporte les options, une date texte et le client connecté', async () => {
    h.auth.mockResolvedValue({ user: { id: 'user-9' } } as never);
    const res = await post(
      {
        studentType: 'DEPENDENT',
        studentInfo: {
          firstName: 'Awa',
          lastName: 'Diallo',
          dateOfBirth: '2010-05-01',
          gender: 'MALE',
          nationality: 'SN',
        },
        contact: { ...contact, phone: '+221770000000' },
        academicInfo: {
          currentLevel: 'L1',
          desiredProgram: 'Médecine',
          academicYear: '2026',
          previousEducation: 'Bac',
        },
        preferences: { language: 'fr', schedule: 'soir', budget: 1500, urgency: 'HIGH' },
        questions: 'Quels dossiers ?',
        schoolId: 'school-1',
      },
      { 'x-request-id': 'req-edu' },
    );
    expect(res.status).toBe(201);
    const arg = h.createQuote.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(arg['clientId']).toBe('user-9');
    expect(arg['studentType']).toBe('DEPENDENT');
    expect(arg['studentInfo']).toMatchObject({
      dateOfBirth: '2010-05-01',
      gender: 'MALE',
      nationality: 'SN',
    });
    expect(arg['contact']).toMatchObject({ phone: '+221770000000' });
    expect(arg['academicInfo']).toEqual({
      currentLevel: 'L1',
      desiredProgram: 'Médecine',
      academicYear: '2026',
      previousEducation: 'Bac',
    });
    expect(arg['preferences']).toEqual({
      language: 'fr',
      schedule: 'soir',
      budget: 1500,
      urgency: 'HIGH',
    });
    expect(arg['questions']).toBe('Quels dossiers ?');
    expect(arg['schoolId']).toBe('school-1');
  });

  it('n’ajoute que les sous-champs présents et convertit une date objet', async () => {
    await post({
      studentType: 'CHILD',
      studentInfo: { firstName: 'Awa', lastName: 'Diallo', gender: 'OTHER' },
      contact,
      academicInfo: { currentLevel: 'L1' },
      preferences: { language: 'en' },
    });
    await post({
      studentInfo: { firstName: 'Awa', lastName: 'Diallo', nationality: 'FR' },
      contact,
      academicInfo: { desiredProgram: 'Droit' },
      preferences: { schedule: 'matin' },
    });
    await post({
      studentInfo: { firstName: 'Awa', lastName: 'Diallo' },
      contact,
      academicInfo: { academicYear: '2027' },
      preferences: { budget: 20 },
    });
    await post({
      studentInfo: { firstName: 'Awa', lastName: 'Diallo' },
      contact,
      academicInfo: { previousEducation: 'Bac' },
      preferences: { urgency: 'LOW' },
    });
    await post({
      studentInfo: { firstName: 'Awa', lastName: 'Diallo' },
      contact,
      academicInfo: {},
      preferences: {},
    });

    const born = new Date('2010-05-01T00:00:00.000Z');
    const spy = vi.spyOn(errorHandler, 'validateBody').mockReturnValue({
      studentType: 'SELF',
      studentInfo: { firstName: 'Awa', lastName: 'Diallo', dateOfBirth: born },
      contact,
    } as never);
    const request = new NextRequest('http://localhost/api/education/inquiry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentInfo: { firstName: 'Awa', lastName: 'Diallo' }, contact }),
    });
    expect((await POST(request)).status).toBe(201);
    const arg = h.createQuote.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    const student = arg['studentInfo'] as Record<string, unknown>;
    expect(student['dateOfBirth']).toBe(born.toISOString());
    spy.mockRestore();

    const partials = h.createQuote.mock.calls.slice(0, 5).map((call) => call[0] as Record<string, unknown>);
    expect((partials[0]?.['academicInfo'] as Record<string, unknown>)['currentLevel']).toBe('L1');
    expect((partials[1]?.['academicInfo'] as Record<string, unknown>)['desiredProgram']).toBe('Droit');
    expect((partials[2]?.['preferences'] as Record<string, unknown>)['budget']).toBe(20);
    expect((partials[3]?.['preferences'] as Record<string, unknown>)['urgency']).toBe('LOW');
    expect(partials[4]?.['academicInfo']).toEqual({});
    expect(partials[4]?.['preferences']).toEqual({});
  });

  it('échoue sans étudiant, sans devis, ou avec une erreur vide', async () => {
    const spy = vi.spyOn(errorHandler, 'validateBody').mockReturnValue({
      contact,
      studentType: 'SELF',
    } as never);
    const request = new NextRequest('http://localhost/api/education/inquiry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contact }),
    });
    expect((await POST(request)).status).toBe(500);
    expect(h.createQuote).not.toHaveBeenCalled();
    spy.mockRestore();

    h.auth.mockResolvedValue({ user: {} } as never);
    h.createQuote.mockResolvedValueOnce({ success: false });
    expect((await post({ studentInfo: { firstName: 'Awa', lastName: 'Diallo' }, contact })).status).toBe(500);

    h.createQuote.mockResolvedValueOnce({ success: false, error: '' });
    expect((await post({ studentInfo: { firstName: 'Awa', lastName: 'Diallo' }, contact })).status).toBe(500);

    h.createQuote.mockResolvedValueOnce({ success: true });
    expect((await post({ studentInfo: { firstName: 'Awa', lastName: 'Diallo' }, contact })).status).toBe(500);

    h.createQuote.mockResolvedValueOnce({ success: true, quote: {} });
    const named = await post({ studentInfo: { firstName: 'Awa', lastName: 'Diallo' }, contact });
    expect(named.status).toBe(201);
  });
});
