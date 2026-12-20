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

  it('affiche la raison sociale comme émetteur et la marque en pied de page', async () => {
    const html = await htmlOf({
      booking: booking({}),
      companyInfo: { ...company, name: 'Raison Sociale (SARL)', brand: 'DiaspoMoney', siret: '42' },
    });
    const text = new DOMParser().parseFromString(html, 'text/html').body.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('ÉMETTEUR: Raison Sociale (SARL)');
    expect(text).toContain('DiaspoMoney - Plateforme de services pour la diaspora');
    expect(text).toContain('SIRET: 42');
    expect(text).not.toMatch(/Tél:|TVA: FR/);

    // Sans marque : la raison sociale seule, sans tiret orphelin
    const unbranded = await htmlOf({ booking: booking({}), companyInfo: company });
    expect(unbranded).not.toContain('Autre -');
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

  /** Montants des lignes du tableau et total TTC, en centimes. */
  function amounts(html: string) {
    const dom = new DOMParser().parseFromString(html, 'text/html');
    const cents = (text: string | null | undefined) =>
      Math.round(parseFloat((text ?? '').replace('€', '').replace(',', '.')) * 100);
    const lines = [...dom.querySelectorAll('.items-table tbody tr')].map(row =>
      cents(row.querySelector('td:last-child')?.textContent),
    );
    return { lines, total: cents(dom.querySelector('.total-final .total-value')?.textContent) };
  }

  it.each([
    ['options comprises dans le total', { totalAmount: '60', basePrice: '50', additionalOptions: '[{"label":"Déplacement","price":10}]' }, [5000, 1000], 6000],
    ['remise déduite du total', { totalAmount: 45, basePrice: 40, discountAmount: 5, additionalOptions: [{ price: 10 }] }, [4000, 1000, -500], 4500],
    ['remise non déduite du total enregistré', { totalAmount: 50, basePrice: 40, discountAmount: 5, additionalOptions: [{ price: 10 }] }, [4000, 1000], 5000],
    ['total calculé, avec centimes', { basePrice: 19.99, additionalOptions: [{ price: 0.1 }, { price: 0.2 }] }, [1999, 10, 20], 2029],
    ['total illisible', { totalAmount: 'offert' }, [0], 0],
  ])('fait totaliser les lignes au montant facturé : %s', async (_cas, metadata, lines, total) => {
    const result = amounts(await htmlOf({ booking: booking(metadata), companyInfo: company }));
    expect(result).toEqual({ lines, total });
    expect(result.lines.reduce((sum, line) => sum + line, 0)).toBe(result.total);
  });

  it('cite sans montant des options plus chères que le total enregistré', async () => {
    const html = await htmlOf({
      booking: booking({ totalAmount: 20, additionalOptions: [{ label: 'Transport', price: 30 }] }),
      companyInfo: company,
    });
    expect(html).toContain('Transport');
    expect(html).toContain('Inclus');
    expect(html).not.toContain('30,00');
    expect(amounts(html)).toMatchObject({ total: 2000 });
  });

  it('n’imprime aucune coordonnée bancaire, et le règlement seulement si Stripe', async () => {
    const unpaid = await htmlOf({ booking: booking({ totalAmount: 60 }), companyInfo: company });
    expect(unpaid).not.toContain('Règlement:');
    const paid = await htmlOf({
      booking: booking({ totalAmount: 60 }),
      companyInfo: company,
      stripeDetails: { paymentIntentId: 'pi_y', amount: 6000, currency: 'eur', status: 'succeeded', created: 1 },
    });
    expect(paid).toContain('Règlement:');
    expect(paid).toContain('Transaction: pi_y');
    for (const html of [unpaid, paid]) expect(html).not.toMatch(/IBAN|BIC|virement|DiaspoMoney Bank/i);
  });

  it.each(['notes', 'additionalNotes'])('affiche en texte une balise saisie dans la réservation (%s)', async noteKey => {
    const xss = (field: string) => `"><img src=x onerror="alert('${field}')"> & ${field}`;
    const html = await htmlOf({
      booking: booking(
        {
          clientName: xss('nom'),
          clientEmail: xss('email'),
          clientPhone: xss('telephone'),
          serviceLabel: xss('service'),
          serviceDescription: xss('description'),
          additionalOptions: [{ label: xss('option'), price: 10 }],
          totalAmount: 60,
          [noteKey]: xss('note'),
        },
        { reservationNumber: xss('reservation') },
      ),
      companyInfo: { ...company, name: xss('societe') },
      stripeDetails: {
        paymentIntentId: xss('transaction'),
        amount: 6000,
        currency: 'eur',
        status: xss('statut'),
        created: 1,
        paymentMethod: { card: { brand: 'visa', last4: xss('carte') } },
      },
    });

    const dom = new DOMParser().parseFromString(html, 'text/html');
    expect([...dom.querySelectorAll('img')].map(img => img.className)).toEqual(['company-logo']);
    expect(dom.querySelector('[onerror]')).toBeNull();
    const fields = [
      'nom', 'email', 'telephone', 'service', 'description', 'option', 'note',
      'reservation', 'societe', 'transaction', 'statut', 'carte',
    ];
    for (const field of fields) expect(dom.body.textContent).toContain(xss(field));
  });

  it('échappe aussi le prénom et le nom séparés', async () => {
    const html = await htmlOf({
      booking: booking({ clientFirstName: '<b>Awa</b>', clientLastName: '<script>1</script>' }),
      companyInfo: company,
    });
    const name = new DOMParser().parseFromString(html, 'text/html').querySelector('.party-name');
    expect(name?.children).toHaveLength(0);
    expect(name?.textContent).toBe('<b>Awa</b> <script>1</script>');
  });

  it('réduit un léger dépassement pour tenir sur une page', async () => {
    html2canvas.mockResolvedValueOnce({ height: 1200, width: 794, toDataURL: () => 'data:image/png;base64,xx' });
    const doc = await generateInvoicePDF({ booking: booking({ totalAmount: 60 }), companyInfo: company });
    expect(doc.addPage).not.toHaveBeenCalled();
    const [, , x, y, width, height] = vi.mocked(doc.addImage).mock.calls[0] as unknown as number[];
    expect([y, height]).toEqual([0, 297]);
    expect(width).toBeLessThan(210);
    expect(x! * 2 + width!).toBeCloseTo(210);
  });
});
