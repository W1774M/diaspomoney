/**
 * PDF de résumé de réservation : droits, sections optionnelles et erreurs.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const pdf = vi.hoisted(() => {
  const lines: string[] = [];
  class jsPDF {
    setFontSize() {
      return this;
    }
    setFont() {
      return this;
    }
    setTextColor() {
      return this;
    }
    text(line: string) {
      lines.push(line);
      return this;
    }
    splitTextToSize(value: string) {
      return value.split('|');
    }
    addPage() {
      lines.push('PAGE');
      return this;
    }
    getNumberOfPages() {
      return 2;
    }
    setPage() {
      return this;
    }
    getCurrentPageInfo() {
      return { pageNumber: 2 };
    }
    output() {
      return new ArrayBuffer(8);
    }
  }
  return { lines, jsPDF };
});

const branding = vi.hoisted(() => ({
  y: 40,
  applyJSPDFBranding: vi.fn(() => branding.y),
  generateJSPDFFooter: vi.fn(),
}));

const bookingService = vi.hoisted(() => ({
  getBookingById: vi.fn(),
}));

vi.mock('jspdf', () => ({ jsPDF: pdf.jsPDF }));
vi.mock('@/lib/pdf/branding', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/pdf/branding')>()),
  applyJSPDFBranding: branding.applyJSPDFBranding,
  generateJSPDFFooter: branding.generateJSPDFFooter,
}));
vi.mock('@/services/booking/booking.service', () => ({ bookingService }));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({ warn: vi.fn(), info: vi.fn(), error: vi.fn() }),
}));
vi.mock('@/auth', () => ({ auth: vi.fn() }));

import { POST } from '@/app/api/bookings/[id]/download-summary/route';
import { auth } from '@/auth';

const BOOKING_ID = '507f1f77bcf86cd799439012';

function session(roles: string[], id = 'admin-1') {
  return { user: { id, roles, email: 'a@example.com' } } as never;
}

function call(
  body: unknown,
  id: string | Promise<{ id: string }> = BOOKING_ID,
  params?: Promise<{ id: string }> | { id: string },
) {
  const request = new NextRequest(`http://localhost/api/bookings/${BOOKING_ID}/download-summary`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-request-id': 'req-1' },
    body: JSON.stringify(body),
  });
  return POST(request, { params: params ?? { id: typeof id === 'string' ? id : BOOKING_ID } });
}

const ALL = [
  'clientInfo',
  'serviceDetails',
  'beneficiaryInfo',
  'appointmentInfo',
  'additionalOptions',
  'progressHistory',
  'providerInfo',
  'paymentInfo',
];

describe('POST download-summary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pdf.lines.length = 0;
    branding.y = 40;
    vi.mocked(auth).mockResolvedValue(session(['ADMIN']));
    bookingService.getBookingById.mockResolvedValue({
      id: BOOKING_ID,
      reservationNumber: 'R-1',
      providerId: 'prov-1',
      serviceId: 'svc-1',
      serviceType: 'HEALTH',
      metadata: {},
    });
  });

  it('refuse sans session, un id invalide, un corps vide ou une réservation absente', async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as never);
    expect((await call({ elements: ['clientInfo'] })).status).toBe(401);

    vi.mocked(auth).mockResolvedValueOnce({ user: {} } as never);
    expect((await call({ elements: ['clientInfo'] })).status).toBe(401);

    expect((await call({ elements: ['clientInfo'] }, 'pas-un-id')).status).toBe(400);
    expect((await call({ elements: [] })).status).toBe(400);

    bookingService.getBookingById.mockResolvedValueOnce(null);
    expect((await call({ elements: ['clientInfo'] })).status).toBe(404);
  });

  it('refuse un client et un prestataire non assigné, accepte le prestataire assigné', async () => {
    vi.mocked(auth).mockResolvedValueOnce(session(['CUSTOMER'], 'client-1'));
    expect((await call({ elements: ['clientInfo'] })).status).toBe(403);

    vi.mocked(auth).mockResolvedValueOnce(session(['PROVIDER'], 'autre'));
    expect((await call({ elements: ['clientInfo'] })).status).toBe(403);

    vi.mocked(auth).mockResolvedValueOnce(session(['PROVIDER'], 'prov-1'));
    const ok = await call({ elements: ['clientInfo'] });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('Content-Type')).toBe('application/pdf');
  });

  it('écrit toutes les sections quand les métadonnées sont complètes', async () => {
    branding.y = 260;
    bookingService.getBookingById.mockResolvedValueOnce({
      id: BOOKING_ID,
      providerId: 'prov-1',
      serviceType: 'HEALTH',
      appointmentDate: '2026-06-01T10:00:00.000Z',
      timeslot: '10:00',
      recipient: { firstName: 'Awa', lastName: 'Diop', phone: '+221', email: 'awa@example.com' },
      metadata: {
        clientFirstName: 'Moussa',
        clientLastName: 'Diop',
        clientEmail: 'moussa@example.com',
        serviceLabel: 'Consultation',
        serviceCategory: 'HEALTH',
        serviceDescription: 'ligne une|ligne deux',
        servicePrice: 40,
        additionalOptions: [{ label: 'Radio', price: 12 }, { id: 'bilan', price: '8' }, {}],
        progressHistory: [
          { step: 1, completed: true, timestamp: '2026-05-01T08:00:00.000Z', validatedByAdmin: true },
          { step: 9, completed: false },
          null,
          { step: 'texte' },
        ],
        assignedProviderType: 'EXTERNAL',
        assignedProviderName: 'Clinique Nord',
        assignedProviderEmail: 'clinique@example.com',
        assignedProviderAssignedAt: '2026-05-02T09:00:00.000Z',
        totalAmount: 52,
        paymentStatus: 'succeeded',
        paymentIntentId: 'pi_1',
      },
    });

    const response = await call({ elements: ALL }, BOOKING_ID, Promise.resolve({ id: BOOKING_ID }));
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Disposition')).toContain(BOOKING_ID);
    expect(pdf.lines.some((line) => line.includes('Moussa Diop'))).toBe(true);
    expect(pdf.lines.some((line) => line.includes('PAGE') || line === 'PAGE')).toBe(true);
    expect(branding.generateJSPDFFooter).toHaveBeenCalled();
    expect(pdf.lines.some((line) => line.includes('Prestataire externe'))).toBe(true);
    expect(pdf.lines.some((line) => line.includes('Réussi'))).toBe(true);
  });

  it('retombe sur les libellés par défaut et un prestataire enregistré', async () => {
    bookingService.getBookingById.mockResolvedValueOnce({
      id: BOOKING_ID,
      reservationNumber: 'R-9',
      providerId: 'prov-9',
      metadata: {
        clientName: 'Client secours',
        beneficiaryFirstName: 'Ben',
        beneficiaryLastName: 'Ef',
        beneficiaryPhone: '+33',
        beneficiaryEmail: 'ben@example.com',
        servicePrice: '15',
        additionalOptions: 'pas du json',
        assignedProviderName: 'Dr Ndiaye',
        paymentStatus: 'inconnu',
        totalAmount: '20',
      },
    });
    vi.mocked(auth).mockResolvedValueOnce(session(['SUPERADMIN']));

    const response = await call({ elements: ALL });
    expect(response.status).toBe(200);
    expect(pdf.lines.some((line) => line.includes('Client secours'))).toBe(true);
    expect(pdf.lines.some((line) => line.includes('Prestataire enregistré'))).toBe(true);
    expect(pdf.lines.some((line) => line.includes('inconnu'))).toBe(true);
    expect(pdf.lines.some((line) => line.includes('R-9'))).toBe(true);
  });

  it('couvre les absences : sans rendez-vous, options vides, bénéficiaire nommé seul', async () => {
    bookingService.getBookingById.mockResolvedValueOnce({
      id: BOOKING_ID,
      reservationNumber: 'R-2',
      metadata: {
        beneficiaryName: 'Seul',
        additionalOptions: [],
        progressHistory: [],
        paymentStatus: 'pending',
      },
    });
    const response = await call({ elements: ['beneficiaryInfo', 'appointmentInfo', 'additionalOptions', 'progressHistory', 'providerInfo', 'paymentInfo', 'serviceDetails'] });
    expect(response.status).toBe(200);
    expect(pdf.lines.some((line) => line.includes('Aucun rendez-vous'))).toBe(true);
    expect(pdf.lines.some((line) => line.includes('Non attribué'))).toBe(true);
    expect(pdf.lines.some((line) => line.includes('En attente'))).toBe(true);
    expect(pdf.lines.some((line) => line.includes('N/A'))).toBe(true);
  });

  it('traduit les erreurs du service', async () => {
    bookingService.getBookingById.mockRejectedValueOnce(new Error('Réservation non trouvée'));
    expect((await call({ elements: ['clientInfo'] })).status).toBe(404);

    bookingService.getBookingById.mockRejectedValueOnce(new Error('pdf cassé'));
    expect((await call({ elements: ['clientInfo'] })).status).toBe(500);

    bookingService.getBookingById.mockRejectedValueOnce('panne');
    const rejected = await call(
      { elements: ['clientInfo'] },
      BOOKING_ID,
      Promise.reject(new Error('params')) as Promise<{ id: string }>,
    );
    expect(rejected.status).toBe(500);
  });
});
