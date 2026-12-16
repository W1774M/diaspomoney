/**
 * Branches du service éducation : recherche, notes et demande de renseignements.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const doubles = vi.hoisted(() => ({
  create: vi.fn(),
  sendNotification: vi.fn(),
  recordMetric: vi.fn(),
  captureException: vi.fn(),
}));

vi.mock('@/repositories', () => ({
  getQuoteRepository: () => ({ create: doubles.create }),
}));
vi.mock('@/services/notification/notification.service', () => ({
  notificationService: { sendNotification: doubles.sendNotification },
}));
vi.mock('@/lib/monitoring/advanced-monitoring', () => ({
  monitoringManager: { recordMetric: doubles.recordMetric },
}));
vi.mock('@sentry/nextjs', () => ({
  captureException: doubles.captureException,
}));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), error: vi.fn(), warn: vi.fn() },
  childLogger: () => ({ debug: vi.fn(), info: vi.fn(), error: vi.fn(), warn: vi.fn() }),
}));

import { educationService } from '@/services/education/education.service';

const inquiry = {
  studentType: 'CHILD' as const,
  studentInfo: { firstName: 'Awa', lastName: 'Diop' },
  academicInfo: { desiredProgram: 'Licence' },
  contact: { name: 'Parent', email: 'parent@example.com' },
  schoolId: 'school_1',
};

describe('EducationService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    doubles.create.mockResolvedValue({ id: 'q1' });
    doubles.sendNotification.mockResolvedValue(undefined);
  });

  it('cherche des écoles avec et sans critères', async () => {
    const all = await educationService.searchSchools({});
    expect(all).toHaveLength(1);
    const filtered = await educationService.searchSchools({
      type: 'UNIVERSITY',
      level: 'HIGHER',
      coordinates: { latitude: 14, longitude: -17, radius: 10 },
    });
    expect(filtered[0]?.name).toContain('Cheikh Anta Diop');
    expect(await educationService.getSchool('school_1')).toBeNull();

    doubles.recordMetric.mockImplementationOnce(() => {
      throw new Error('métrique');
    });
    await expect(educationService.searchSchools({})).rejects.toThrow('métrique');
    expect(doubles.captureException).toHaveBeenCalled();
  });

  it('calcule la lettre de A+ à F', async () => {
    const grades = [95, 87, 82, 77, 72, 67, 62, 57, 52, 47, 42, 30];
    const letters = [];
    for (const grade of grades) {
      const recorded = await educationService.recordGrade('s', 'c', '2026', 'T1', grade, 100, 'prof');
      letters.push(recorded.letterGrade);
    }
    expect(letters).toEqual(['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'F']);

    const withComment = await educationService.recordGrade('s', 'c', '2026', 'T1', 10, 10, 'prof', 'bien');
    expect(withComment.comments).toBe('bien');
  });

  it('enregistre une demande, même si la notification échoue', async () => {
    const created = await educationService.createEducationInquiry({
      ...inquiry,
      preferences: { language: 'fr', urgency: 'HIGH' },
      academicInfo: { currentLevel: 'Terminale', desiredProgram: 'Licence' },
      questions: 'Quels frais ?',
    });
    expect(created.id).toBe('q1');
    expect(doubles.sendNotification).toHaveBeenCalled();

    await educationService.createEducationInquiry({
      ...inquiry,
      contact: { name: 'Sans', email: '' },
      schoolId: '',
      academicInfo: {},
    });
    expect(doubles.sendNotification).toHaveBeenCalledTimes(1);

    doubles.sendNotification.mockRejectedValueOnce(new Error('smtp'));
    await expect(educationService.createEducationInquiry(inquiry)).resolves.toEqual({ id: 'q1' });
    expect(doubles.captureException).toHaveBeenCalled();

    doubles.create.mockRejectedValueOnce(new Error('doublon'));
    await expect(educationService.createEducationInquiry(inquiry)).rejects.toThrow('doublon');
  });

  it('note une présence et un paiement, et rend un bulletin vide', async () => {
    const payment = await educationService.payTuition('enr', 1000, 'XOF', 'CARD');
    expect(payment.success).toBe(true);

    const attendance = await educationService.recordAttendance(
      's',
      'c',
      new Date('2026-03-01'),
      'LATE',
      'prof',
      'retard',
    );
    expect(attendance.status).toBe('LATE');
    expect(attendance.notes).toBe('retard');

    const bare = await educationService.recordAttendance('s', 'c', new Date(), 'PRESENT', 'prof');
    expect(bare.notes).toBe('');

    const transcript = await educationService.getStudentTranscript('s', '2026');
    expect(transcript.gpa).toBe(0);
    expect(await educationService.getStudentTranscript('s')).toBeTruthy();

    const enrolled = await educationService.enrollStudent(
      { firstName: 'Awa', lastName: 'Diop', email: 'awa@example.com' } as never,
      'school',
      'prog',
      '2026',
    );
    expect(enrolled.status).toBe('PENDING');
    expect(doubles.sendNotification).toHaveBeenCalled();

    doubles.sendNotification.mockRejectedValueOnce(new Error('sms'));
    await expect(
      educationService.enrollStudent(
        { firstName: 'Awa', lastName: 'Diop', email: 'awa@example.com' } as never,
        'school',
        'prog',
        '2026',
      ),
    ).rejects.toThrow('sms');
  });
});
