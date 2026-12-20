/**
 * Branches restantes de POST /api/btp/quote.
 */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  auth: vi.fn(async (): Promise<unknown> => null),
  createQuote: vi.fn(async (_input?: { contact?: Record<string, unknown> }) => ({
    success: true,
    quote: { id: 'q-1', costEstimate: 4200 },
  })),
}));

vi.mock('@/auth', () => ({ auth: () => h.auth() }));
vi.mock('@/facades', () => ({
  quoteFacade: { createQuote: h.createQuote },
}));
vi.mock('@/lib/logger', () => ({
  childLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

import { POST } from '@/app/api/btp/quote/route';

function post(body: unknown) {
  return POST(
    new NextRequest('http://localhost/api/btp/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-request-id': 'req-1' },
      body: JSON.stringify(body),
    }),
  );
}

const base = {
  projectType: 'rénovation',
  area: 80,
  location: { city: 'Dakar', country: 'SN' },
  contact: { name: 'Awa Diallo', email: 'awa@example.com' },
};

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue(null);
  h.createQuote.mockResolvedValue({
    success: true,
    quote: { id: 'q-1', costEstimate: 4200 },
  });
});

describe('POST /api/btp/quote — branches', () => {
  it('passe features vides et options timeline/description/urgency', async () => {
    const res = await post({
      ...base,
      timeline: '3 mois',
      description: 'Travaux',
      urgency: 'HIGH',
      providerId: 'prov-9',
    });
    expect(res.status).toBe(201);
    expect(h.createQuote).toHaveBeenCalledWith(
      expect.objectContaining({
        features: [],
        timeline: '3 mois',
        description: 'Travaux',
        urgency: 'HIGH',
        providerId: 'prov-9',
        contact: expect.objectContaining({ email: 'awa@example.com' }),
      }),
    );
    expect(h.createQuote.mock.calls[0]![0]!.contact).not.toHaveProperty('phone');
  });

  it('échoue sans location et sans quote facade', async () => {
    const noLocation = await post({
      projectType: 'rénovation',
      area: 80,
      contact: { name: 'Awa Diallo', email: 'awa@example.com' },
    });
    expect(noLocation.status).toBe(500);
    expect(h.createQuote).not.toHaveBeenCalled();

    h.createQuote.mockResolvedValueOnce({ success: false } as never);
    const facadeFail = await post({
      ...base,
      features: ['plomberie'],
      contact: { name: 'Awa', email: 'awa@example.com', phone: '+221770000000' },
    });
    expect(facadeFail.status).toBe(500);
  });

  it('accepte contact.phone et features définies', async () => {
    const res = await post({
      ...base,
      features: ['électricité'],
      contact: { name: 'Awa', email: 'awa@example.com', phone: '+221770000000' },
    });
    expect(res.status).toBe(201);
    expect(h.createQuote).toHaveBeenCalledWith(
      expect.objectContaining({
        features: ['électricité'],
        contact: expect.objectContaining({ phone: '+221770000000' }),
      }),
    );
  });
});
