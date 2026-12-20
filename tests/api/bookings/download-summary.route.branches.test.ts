/**
 * Branches restantes de POST /api/bookings/[id]/download-summary.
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
      return [value];
    }
    addPage() {
      return this;
    }
    getNumberOfPages() {
      return 1;
    }
    setPage() {
      return this;
    }
    getCurrentPageInfo() {
      return { pageNumber: 1 };
    }
    output() {
      return new ArrayBuffer(8);
    }
  }
  return { lines, jsPDF };
});

const branding = vi.hoisted(() => ({
  applyJSPDFBranding: vi.fn(() => 40),
  generateJSPDFFooter: vi.fn(),
}));

const bookingService = vi.hoisted(() => ({
  getBookingById: vi.fn(async (_id?: string) => null as Record<string, unknown> | null),
}));

const authMock = vi.hoisted(() => ({
  auth: vi.fn(async (): Promise<unknown> => ({
    user: { id: 'admin-1', roles: ['ADMIN'] },
  })),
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
vi.mock('@/auth', () => ({ auth: () => authMock.auth() }));

import { POST } from '@/app/api/bookings/[id]/download-summary/route';

const BOOKING_ID = '507f1f77bcf86cd799439012';

function call(body: unknown, opts?: { headers?: Record<string, string> }) {
  return POST(
    new NextRequest(`http://localhost/api/bookings/${BOOKING_ID}/download-summary`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(opts?.headers ?? {}),
      },
      body: JSON.stringify(body),
    }),
    { params: { id: BOOKING_ID } },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  pdf.lines.length = 0;
  authMock.auth.mockResolvedValue({ user: { id: 'admin-1', roles: ['ADMIN'] } });
  bookingService.getBookingById.mockResolvedValue({
    id: BOOKING_ID,
    reservationNumber: 'R-1',
    providerId: 'prov-1',
    metadata: {},
  });
});

describe('POST download-summary — branches restantes', () => {
  it('traite roles absents comme non-admin (sans x-request-id)', async () => {
    authMock.auth.mockResolvedValueOnce({ user: { id: 'admin-1' } });
    const res = await call({ elements: ['clientInfo'] });
    expect(res.status).toBe(403);
  });

  it('bénéficiaire recipient sans téléphone/email et noms vides', async () => {
    bookingService.getBookingById.mockResolvedValueOnce({
      id: BOOKING_ID,
      recipient: { firstName: '', lastName: '' },
      metadata: {},
    });
    const res = await call({ elements: ['beneficiaryInfo'] });
    expect(res.status).toBe(200);
    expect(pdf.lines.some((line) => line.includes('N/A'))).toBe(true);
  });

  it('bénéficiaire via metadata sans first+last, options absentes', async () => {
    bookingService.getBookingById.mockResolvedValueOnce({
      id: BOOKING_ID,
      metadata: { beneficiaryFirstName: 'Ben' },
    });
    const res = await call({
      elements: ['beneficiaryInfo', 'additionalOptions', 'paymentInfo'],
    });
    expect(res.status).toBe(200);
    expect(pdf.lines.some((line) => line.includes('N/A'))).toBe(true);
    expect(pdf.lines.some((line) => line.includes('En attente'))).toBe(true);
  });

  it('prestataire externe sans nom/email et enregistré sans nom', async () => {
    bookingService.getBookingById.mockResolvedValueOnce({
      id: BOOKING_ID,
      metadata: { assignedProviderType: 'EXTERNAL' },
    });
    expect((await call({ elements: ['providerInfo'] })).status).toBe(200);
    expect(pdf.lines.some((line) => line.includes('Prestataire externe'))).toBe(true);

    pdf.lines.length = 0;
    bookingService.getBookingById.mockResolvedValueOnce({
      id: BOOKING_ID,
      providerId: 'prov-9',
      metadata: {},
    });
    expect((await call({ elements: ['providerInfo'] })).status).toBe(200);
    expect(pdf.lines.some((line) => line.includes('Prestataire enregistré'))).toBe(true);
  });
});
