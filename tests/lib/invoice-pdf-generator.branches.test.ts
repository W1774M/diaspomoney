/**
 * Branches restantes du HTML de facture : replis de montant, d’identité et de paiement.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { InvoiceData } from '@/lib/invoice-pdf-generator';

const { html2canvas } = vi.hoisted(() => ({
  html2canvas: vi.fn(),
}));

vi.mock('html2canvas', () => ({ default: html2canvas }));
vi.mock('jspdf', () => ({
  jsPDF: vi.fn(function JsPDF(this: { addImage: ReturnType<typeof vi.fn>; addPage: ReturnType<typeof vi.fn> }) {
    this.addImage = vi.fn();
    this.addPage = vi.fn();
  }),
}));

import { generateInvoicePDF } from '@/lib/invoice-pdf-generator';

const company = {
  name: 'Autre',
  address: '2 rue',
  city: 'Lyon',
  postalCode: '69001',
  country: 'France',
  email: 'factures@exemple.fr',
};

async function htmlOf(data: InvoiceData): Promise<string> {
  let html = '';
  html2canvas.mockImplementationOnce(async (el: HTMLElement) => {
    html = el.innerHTML;
    return { height: 100, width: 794, toDataURL: () => 'data:image/png;base64,xx' };
  });
  await generateInvoicePDF(data);
  return html;
}

function booking(metadata: Record<string, unknown>, extra: Record<string, unknown> = {}): InvoiceData['booking'] {
  return {
    id: '507f1f77bcf86cd7994390ab',
    createdAt: '2026-03-15T10:00:00.000Z',
    metadata,
    ...extra,
  } as InvoiceData['booking'];
}

describe('facture PDF — branches', () => {
  beforeEach(() => {
    html2canvas.mockReset();
  });

  it('retombe sur le client, le service et le site par défaut', async () => {
    const html = await htmlOf({ booking: booking({}), companyInfo: company });
    expect(html).toContain('Client');
    expect(html).toContain('Service');
    expect(html).toContain('FAC-2026-994390AB');
    expect(html).toContain('Logo_DispoMoney_horiz.webp');
    expect(html).toContain('#F97015');
    expect(html).not.toMatch(/#667eea|#764ba2/i);
    expect(html).toContain('www.diaspomoney.fr');
    expect(html).not.toContain('Plateforme de services');
    expect(html).not.toContain('Transaction ID');
  });

  it('lit un total texte, une note, et un paiement sans carte', async () => {
    const html = await htmlOf({
      booking: booking({
        totalAmount: '1 250,50 €',
        notes: 'Apporter l’ordonnance',
        serviceLabel: 'Bilan',
      }),
      companyInfo: { ...company, name: 'DiaspoMoney', website: 'https://diaspomoney.fr' },
      stripeDetails: {
        paymentIntentId: 'pi_x',
        amount: 125050,
        currency: 'eur',
        status: 'processing',
        created: 0,
        paymentMethod: { type: 'card' },
      },
    });
    expect(html).toContain('1250,50');
    expect(html).toContain('Apporter');
    expect(html).toContain('Carte bancaire');
    expect(html).toContain('processing');
    expect(html).toContain('Plateforme de services');
    expect(html).not.toContain('Date de paiement');
  });

  it('additionne un prix de base, des options et une remise, sous toutes les formes', async () => {
    const fromNumbers = await htmlOf({
      booking: booking({
        basePrice: 40,
        additionalOptions: [{ price: 'nope' }, { id: 'opt-1', price: '8' }, { price: 2 }],
        discountAmount: 5,
      }),
    companyInfo: company,
    });
    expect(fromNumbers).toContain('opt-1');
    expect(fromNumbers).toContain('Option');
    expect(fromNumbers).toContain('45,00');

    const fromStrings = await htmlOf({
      booking: booking({
        basePrice: '20,00 EUR',
        optionsPrice: 4,
        discountAmount: '1,50',
        additionalOptions: { pas: 'un tableau' },
        additionalNotes: 'Créneau matin',
      }),
      companyInfo: company,
    });
    expect(fromStrings).toContain('22,50');
    expect(fromStrings).toContain('Créneau matin');

    const fromService = await htmlOf({
      booking: booking({ servicePrice: 15, optionsPrice: '3,00' }),
      companyInfo: company,
    });
    expect(fromService).toContain('18,00');

    const fromServiceText = await htmlOf({
      booking: booking({ servicePrice: '9', additionalOptions: '["pas un objet"]' }),
      companyInfo: company,
    });
    expect(fromServiceText).toContain('9,00');

    const empty = await htmlOf({
      booking: booking({ totalAmount: { brut: 10 } }),
      companyInfo: company,
    });
    expect(empty).toContain('0,00');
  });
});
