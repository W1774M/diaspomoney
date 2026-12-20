/**
 * Générateur de facture PDF avec jsPDF
 * Utilise HTML pour créer une facture professionnelle selon les standards fintech
 */

import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import type { BookingResponse } from '@/lib/mappers/booking.mapper';
import { escapeHtml } from '@/lib/email/templates/layout';
import { DIASPOMONEY_BRANDING } from '@/lib/pdf/branding';

export interface StripePaymentDetails {
  paymentIntentId: string;
  amount: number;
  currency: string;
  status: string;
  created: number;
  paymentMethod?: {
    type?: string;
    card?: {
      brand?: string;
      last4?: string;
    };
  };
  charges?: {
    data?: Array<{
      receipt_url?: string;
      receipt_number?: string;
    }>;
  };
}

export interface InvoiceData {
  booking: BookingResponse;
  stripeDetails?: StripePaymentDetails | undefined;
  companyInfo: {
    /** Raison sociale de l'émetteur. */
    name: string;
    /** Nom commercial affiché en pied de page ; la raison sociale par défaut. */
    brand?: string;
    address: string;
    city: string;
    postalCode: string;
    country: string;
    email: string;
    phone?: string;
    siret?: string;
    vatNumber?: string;
    website?: string;
  };
}

/** Au-delà de ce rapport à la hauteur A4, la facture passe sur plusieurs pages. */
const MAX_SHRINK_TO_FIT_RATIO = 1.15;

/** Lit un montant de métadonnée, nombre ou texte (« 1 250,50 € ») ; undefined pour tout autre type. */
function parseAmount(value: unknown): number | undefined {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return undefined;
  const amount = parseFloat(value.replace(/[^\d.,]/g, '').replace(',', '.'));
  return Number.isNaN(amount) ? undefined : amount;
}

function toCents(amount: number): number {
  return Math.round(Number(amount.toFixed(2)) * 100); // même arrondi que formatEuros
}

function formatEuros(amount: number): string {
  return `${amount.toFixed(2).replace('.', ',')}€`;
}

/** Options de la réservation (tableau ou JSON) ; null si elles sont absentes ou illisibles. */
function parseInvoiceOptions(raw: unknown): Array<{ label: string; price: number }> | null {
  if (!raw) return null;
  try {
    const options = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(options)) return null;
    return options.map((option: any) => ({
      label: option.label || option.id || 'Option',
      price: typeof option.price === 'number' ? option.price : parseFloat(option.price) || 0,
    }));
  } catch {
    return null;
  }
}

/**
 * Génère le template HTML de la facture.
 *
 * Ce HTML est injecté dans le document de l'application (innerHTML) : toute donnée
 * variable doit y passer par `escapeHtml`.
 */
function generateInvoiceHTML(data: InvoiceData): string {
  const { booking, stripeDetails, companyInfo } = data;
  const { colors, logoPath, logoDimensions, company: platform } = DIASPOMONEY_BRANDING;
  const footerBrand = companyInfo.brand ?? companyInfo.name;

  // Formater les dates
  const issueDate = new Date(booking.createdAt).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const paymentDate = stripeDetails?.created
    ? new Date(stripeDetails.created * 1000).toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    : null;

  // Numéro de facture
  const reservationNumber = booking.reservationNumber || booking.id.slice(-8).toUpperCase();
  const invoiceNumber = `FAC-${new Date(booking.createdAt).getFullYear()}-${reservationNumber}`;

  // Informations client
  const clientName =
    booking.metadata?.['clientFirstName'] && booking.metadata?.['clientLastName']
      ? `${booking.metadata['clientFirstName']} ${booking.metadata['clientLastName']}`
      : booking.metadata?.['clientName'] || 'Client';

  const clientEmail = booking.metadata?.['clientEmail'] || '';
  const clientPhone = booking.metadata?.['clientPhone'] || '';

  // Service
  const serviceName = booking.metadata?.['serviceLabel'] || booking.serviceId || 'Service';
  const serviceDescription = booking.metadata?.['serviceDescription'] || '';

  // Montants : le total facturé est totalAmount, sinon basePrice + options - remise
  const metadata = booking.metadata;
  const options = parseInvoiceOptions(metadata?.['additionalOptions']);
  const basePrice = parseAmount(metadata?.['basePrice']) ?? parseAmount(metadata?.['servicePrice']) ?? 0;
  const optionsPrice = options
    ? options.reduce((sum, option) => sum + option.price, 0)
    : (parseAmount(metadata?.['optionsPrice']) ?? 0);
  const discountAmount = parseAmount(metadata?.['discountAmount']) ?? 0;
  const computedTotal = basePrice + optionsPrice - discountAmount;

  const subtotal = metadata?.['totalAmount'] ? (parseAmount(metadata['totalAmount']) ?? 0) : computedTotal;
  const tax = 0; // TVA à 0% pour les services numériques
  const total = subtotal + tax;

  // Lignes, en centimes pour que leur somme soit exactement le total affiché.
  // La remise n'est détaillée que si elle est réellement déduite du total enregistré.
  const subtotalCents = toCents(subtotal);
  const discountCents =
    discountAmount > 0 && toCents(computedTotal) === subtotalCents ? toCents(discountAmount) : 0;
  const optionsCents = (options ?? []).reduce((sum, option) => sum + toCents(option.price), 0);
  const detailedServiceCents = subtotalCents - optionsCents + discountCents;
  // Options plus chères que le total (données incohérentes) : les citer sans montant
  const optionsIncluded = detailedServiceCents < 0;
  const serviceCents = optionsIncluded ? subtotalCents : detailedServiceCents;
  const showDiscount = discountCents > 0 && !optionsIncluded;

  const quantity = 1;
  const additionalOptionsHTML = (options ?? [])
    .map(option => {
      const price = optionsIncluded ? 'Inclus' : formatEuros(option.price);
      return `
            <tr class="option-row">
              <td class="option-desc">+ ${escapeHtml(option.label)}</td>
              <td class="text-center">1</td>
              <td class="text-right">${price}</td>
              <td class="text-right">${price}</td>
            </tr>
          `;
    })
    .join('');
  const discountHTML = showDiscount
    ? `
            <tr class="option-row">
              <td class="option-desc">Remise</td>
              <td class="text-center">1</td>
              <td class="text-right">-${formatEuros(discountCents / 100)}</td>
              <td class="text-right">-${formatEuros(discountCents / 100)}</td>
            </tr>
          `
    : '';

  // Informations de paiement Stripe (seront intégrées dans le footer)
  let paymentInfoHTML = '';
  if (stripeDetails) {
    const cardInfo =
      stripeDetails.paymentMethod?.card?.brand && stripeDetails.paymentMethod?.card?.last4
        ? `${stripeDetails.paymentMethod.card.brand.toUpperCase()} •••• ${stripeDetails.paymentMethod.card.last4}`
        : 'Carte bancaire';

    paymentInfoHTML = `
      <p><strong>Transaction ID:</strong> ${escapeHtml(stripeDetails.paymentIntentId)}</p>
      <p><strong>Moyen de paiement:</strong> ${escapeHtml(cardInfo)}</p>
      ${paymentDate ? `<p><strong>Date de paiement:</strong> ${paymentDate}</p>` : ''}
      <p><strong>Statut:</strong> <span class="status-${escapeHtml(stripeDetails.status)}">${stripeDetails.status === 'succeeded' ? 'Payé' : escapeHtml(stripeDetails.status)}</span></p>
    `;
  }

  // Calculer la date d'échéance (30 jours par défaut)
  const dueDate = new Date(booking.createdAt);
  dueDate.setDate(dueDate.getDate() + 30);
  const dueDateFormatted = dueDate.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="UTF-8">
        <style>
          * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
          }
          body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            color: ${colors.text};
            background: ${colors.background};
            padding: 15mm;
            width: 210mm;
            min-height: 297mm;
          }
          .invoice-container {
            background: white;
            padding: 15mm 20mm;
            min-height: 267mm;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            margin-bottom: 18px;
            padding-bottom: 14px;
            border-bottom: 1px solid ${colors.border};
          }
          .brand-strip {
            /* Placé dans la marge haute : n'allonge pas la page */
            height: 6px;
            margin-top: -30px;
            margin-bottom: 24px;
            background: linear-gradient(135deg, ${colors.accent} 0%, ${colors.primary} 100%);
            border-radius: 3px;
          }
          .company-logo {
            display: block;
            width: ${logoDimensions.width}px;
            height: ${logoDimensions.height}px;
            /* Compense la marge transparente de l'image */
            margin: -10px 0 -4px -10px;
          }
          .company-info {
            font-size: 9px;
            line-height: 1.8;
            color: ${colors.textLight};
            margin-top: 8px;
          }
          .invoice-title-section {
            text-align: right;
          }
          .invoice-title {
            font-size: 36px;
            font-weight: 900;
            color: ${colors.heading};
            margin-bottom: 15px;
            letter-spacing: 1px;
          }
          .invoice-details {
            font-size: 9px;
            line-height: 1.8;
            color: ${colors.text};
          }
          .invoice-detail-row {
            margin-bottom: 3px;
          }
          .invoice-detail-label {
            font-weight: 600;
          }
          .parties-section {
            display: flex;
            justify-content: space-between;
            margin: 18px 0;
            padding: 14px 0;
            border-top: 1px solid ${colors.border};
            border-bottom: 1px solid ${colors.border};
          }
          .party {
            flex: 1;
          }
          .party-title {
            font-size: 9px;
            font-weight: 700;
            color: ${colors.heading};
            margin-bottom: 12px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }
          .party-details {
            font-size: 8px;
            line-height: 2;
            color: ${colors.text};
          }
          .party-name {
            font-weight: 600;
            margin-bottom: 4px;
          }
          .items-section {
            margin: 18px 0;
          }
          .items-table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 15px;
          }
          .items-table thead {
            border-bottom: 1px solid ${colors.accent};
          }
          .items-table th {
            padding: 10px 8px;
            text-align: left;
            font-size: 8px;
            font-weight: 700;
            color: ${colors.text};
            text-transform: uppercase;
            letter-spacing: 0.5px;
            text-decoration: underline;
          }
          .items-table th.text-right {
            text-align: right;
          }
          .items-table th.text-center {
            text-align: center;
          }
          .items-table tbody tr {
            border-bottom: 1px solid ${colors.border};
          }
          .items-table td {
            padding: 12px 8px;
            font-size: 9px;
            color: ${colors.text};
            vertical-align: top;
          }
          .items-table td.text-right {
            text-align: right;
          }
          .items-table td.text-center {
            text-align: center;
          }
          .item-desc {
            font-weight: 500;
          }
          .item-desc-small {
            font-size: 8px;
            color: ${colors.textLight};
            margin-top: 4px;
            font-style: italic;
          }
          .option-row {
            background: ${colors.background};
          }
          .option-desc {
            padding-left: 15px;
            color: ${colors.textLight};
            font-size: 8px;
          }
          .totals-section {
            margin-top: 18px;
            display: flex;
            justify-content: flex-end;
          }
          .totals-container {
            width: 200px;
          }
          .total-row {
            display: flex;
            justify-content: space-between;
            margin-bottom: 8px;
            font-size: 9px;
            padding: 4px 0;
          }
          .total-label {
            font-weight: 700;
            color: ${colors.text};
          }
          .total-value {
            font-weight: 700;
            color: ${colors.text};
          }
          .total-final {
            margin-top: 10px;
            padding-top: 10px;
            border-top: 1px solid ${colors.accent};
            font-size: 11px;
          }
          .total-final .total-label,
          .total-final .total-value {
            color: ${colors.heading};
            font-weight: 900;
          }
          .footer-section {
            margin-top: 26px;
            display: flex;
            justify-content: space-between;
            gap: 40px;
            padding-top: 20px;
            border-top: 1px solid ${colors.border};
          }
          .payment-info,
          .terms-info {
            flex: 1;
          }
          .footer-title {
            font-size: 9px;
            font-weight: 700;
            color: ${colors.heading};
            margin-bottom: 10px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }
          .footer-content {
            font-size: 8px;
            line-height: 1.8;
            color: ${colors.text};
          }
          .footer-content p {
            margin-bottom: 4px;
          }
          .bank-details {
            margin-top: 6px;
          }
          .bank-detail-row {
            margin-bottom: 3px;
          }
          .payment-section {
            margin: 16px 0;
            padding: 12px 15px;
            background: ${colors.soft};
            border-left: 3px solid ${colors.accent};
          }
          .payment-section-title {
            font-size: 9px;
            font-weight: 700;
            margin-bottom: 8px;
            color: ${colors.heading};
            text-transform: uppercase;
          }
          .payment-details {
            font-size: 8px;
            line-height: 1.8;
            color: ${colors.text};
          }
          .status-succeeded {
            color: ${colors.success};
            font-weight: 700;
          }
        </style>
      </head>
      <body>
        <div class="invoice-container">
          <!-- Header -->
          <div class="brand-strip"></div>
          <div class="header">
            <div>
              <img class="company-logo" src="${logoPath}" alt="DiaspoMoney" width="${logoDimensions.width}" height="${logoDimensions.height}">
              <div class="company-info">
                ${companyInfo.phone ? `Tél: ${escapeHtml(companyInfo.phone)}<br>` : ''}
                Email: ${escapeHtml(companyInfo.email)}<br>
                ${escapeHtml(companyInfo.address)}<br>
                ${escapeHtml(companyInfo.postalCode)} ${escapeHtml(companyInfo.city)}, ${escapeHtml(companyInfo.country)}<br>
                ${companyInfo.siret ? `SIRET: ${escapeHtml(companyInfo.siret)}<br>` : ''}
                ${companyInfo.vatNumber ? `TVA: ${escapeHtml(companyInfo.vatNumber)}` : ''}
              </div>
            </div>
            <div class="invoice-title-section">
              <div class="invoice-title">FACTURE</div>
              <div class="invoice-details">
                <div class="invoice-detail-row">
                  <span class="invoice-detail-label">FACTURE N°:</span> ${escapeHtml(invoiceNumber)}
                </div>
                <div class="invoice-detail-row">
                  <span class="invoice-detail-label">DATE:</span> ${issueDate.replace(/\s/g, ' ')}
                </div>
                <div class="invoice-detail-row">
                  <span class="invoice-detail-label">ÉCHÉANCE:</span> ${dueDateFormatted}
                </div>
              </div>
            </div>
          </div>

          <!-- Parties Section -->
          <div class="parties-section">
            <div class="party">
              <div class="party-title">ÉMETTEUR:</div>
              <div class="party-details">
                ${escapeHtml(companyInfo.name)}<br>
                ${companyInfo.phone ? `Tél: ${escapeHtml(companyInfo.phone)}<br>` : ''}
                Email: ${escapeHtml(companyInfo.email)}<br>
                ${escapeHtml(companyInfo.address)}<br>
                ${escapeHtml(companyInfo.postalCode)} ${escapeHtml(companyInfo.city)}, ${escapeHtml(companyInfo.country)}
              </div>
            </div>
            <div class="party">
              <div class="party-title">DESTINATAIRE:</div>
              <div class="party-details">
                <div class="party-name">${escapeHtml(clientName)}</div>
                ${clientEmail ? `${escapeHtml(clientEmail)}<br>` : ''}
                ${clientPhone ? `Tél: ${escapeHtml(clientPhone)}` : ''}
              </div>
            </div>
          </div>

          ${paymentInfoHTML ? `
          <div class="payment-section">
            <div class="payment-section-title">Informations de paiement</div>
            <div class="payment-details">
              ${paymentInfoHTML}
            </div>
          </div>
          ` : ''}

          <!-- Items Section -->
          <div class="items-section">
            <table class="items-table">
              <thead>
                <tr>
                  <th>Description:</th>
                  <th class="text-center">Quantité:</th>
                  <th class="text-right">Prix unitaire HT:</th>
                  <th class="text-right">Total HT:</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td class="item-desc">
                    ${escapeHtml(serviceName)}
                    ${serviceDescription ? `<div class="item-desc-small">${escapeHtml(serviceDescription)}</div>` : ''}
                  </td>
                  <td class="text-center">${quantity}</td>
                  <td class="text-right">${formatEuros(serviceCents / 100)}</td>
                  <td class="text-right">${formatEuros(serviceCents / 100)}</td>
                </tr>
                ${additionalOptionsHTML}
                ${discountHTML}
              </tbody>
            </table>
          </div>

          <!-- Totals Section -->
          <div class="totals-section">
            <div class="totals-container">
              <div class="total-row">
                <span class="total-label">TOTAL HT:</span>
                <span class="total-value">${formatEuros(subtotal)}</span>
              </div>
              <div class="total-row">
                <span class="total-label">TVA:</span>
                <span class="total-value">${formatEuros(tax)}</span>
              </div>
              ${showDiscount ? '' : `
              <div class="total-row">
                <span class="total-label">REMISE:</span>
                <span class="total-value">-</span>
              </div>
              `}
              <div class="total-row total-final">
                <span class="total-label">TOTAL TTC:</span>
                <span class="total-value">${formatEuros(total)}</span>
              </div>
            </div>
          </div>

          <!-- Footer Section -->
          <div class="footer-section">
            ${stripeDetails ? `
            <div class="payment-info">
              <div class="footer-title">Règlement:</div>
              <div class="footer-content">
                <p>Par carte bancaire via Stripe:</p>
                <div class="bank-details">
                  <div class="bank-detail-row">Transaction: ${escapeHtml(stripeDetails.paymentIntentId)}</div>
                  ${stripeDetails.paymentMethod?.card ? `
                  <div class="bank-detail-row">Carte: ${escapeHtml(stripeDetails.paymentMethod.card.brand?.toUpperCase())} •••• ${escapeHtml(stripeDetails.paymentMethod.card.last4)}</div>
                  ` : ''}
                </div>
              </div>
            </div>
            ` : ''}
            <div class="terms-info">
              <div class="footer-title">Termes & Conditions</div>
              <div class="footer-content">
                <p>En cas de retard de paiement, des pénalités de retard au taux de trois fois le taux d'intérêt légal seront appliquées, ainsi qu'une indemnité forfaitaire pour frais de recouvrement de 40 euros.</p>
                <p style="margin-top: 8px;">Pour les conditions générales, consultez notre site web: <strong>www.diaspomoney.fr</strong></p>
                ${booking.metadata?.['notes'] || booking.metadata?.['additionalNotes'] ? `
                <p style="margin-top: 10px; font-style: italic; color: ${colors.textLight};">
                  ${escapeHtml(booking.metadata?.['notes'] || booking.metadata?.['additionalNotes'])}
                </p>
                ` : ''}
              </div>
            </div>
          </div>
          
          <!-- Branding Footer -->
          <div style="margin-top: 22px; padding-top: 14px; border-top: 2px solid ${colors.accent}; text-align: center;">
            <p style="font-size: 10px; color: ${colors.heading}; font-weight: 600; margin-bottom: 5px;">
              ${escapeHtml(footerBrand)}${footerBrand === platform.name ? ` - ${platform.tagline}` : ''}
            </p>
            <p style="font-size: 8px; color: ${colors.textLight};">
              ${escapeHtml(companyInfo.email)} | ${escapeHtml(companyInfo.website || 'www.diaspomoney.fr')}
            </p>
          </div>
        </div>
      </body>
    </html>
  `;

  return html;
}

/**
 * Génère une facture PDF professionnelle à partir des données de booking et Stripe
 * Utilise un template HTML converti en PDF avec jsPDF
 */
export async function generateInvoicePDF(data: InvoiceData): Promise<jsPDF> {
  // Créer le template HTML
  const htmlContent = generateInvoiceHTML(data);

  // Créer un élément temporaire pour le HTML
  const tempDiv = document.createElement('div');
  tempDiv.innerHTML = htmlContent;
  tempDiv.style.position = 'absolute';
  tempDiv.style.left = '-9999px';
  tempDiv.style.width = '210mm';
  document.body.appendChild(tempDiv);

  try {
    // Convertir HTML en canvas avec html2canvas
    const canvas = await html2canvas(tempDiv, {
      scale: 2,
      useCORS: true,
      logging: false,
      width: 794, // 210mm en pixels à 96 DPI
      height: tempDiv.scrollHeight,
    });

    // Créer le PDF avec jsPDF
    const pdfWidth = 210; // A4 width in mm
    const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

    const doc = new jsPDF({
      orientation: pdfHeight > 297 ? 'portrait' : 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    // Si le contenu dépasse une page, diviser en plusieurs pages
    const pageHeight = 297; // A4 height in mm

    // Léger dépassement : réduire pour tenir sur une page plutôt que d'en ajouter une presque vide
    if (pdfHeight > pageHeight && pdfHeight <= pageHeight * MAX_SHRINK_TO_FIT_RATIO) {
      const fittedWidth = (pdfWidth * pageHeight) / pdfHeight;
      doc.addImage(
        canvas.toDataURL('image/png'),
        'PNG',
        (pdfWidth - fittedWidth) / 2,
        0,
        fittedWidth,
        pageHeight,
      );
      return doc;
    }

    let heightLeft = pdfHeight;
    let position = 0;

    // Ajouter la première page
    doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, position, pdfWidth, pdfHeight);
    heightLeft -= pageHeight;

    // Ajouter des pages supplémentaires si nécessaire
    while (heightLeft > 0) {
      position = heightLeft - pdfHeight;
      doc.addPage();
      doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, position, pdfWidth, pdfHeight);
      heightLeft -= pageHeight;
    }

    return doc;
  } finally {
    // Nettoyer l'élément temporaire
    document.body.removeChild(tempDiv);
  }
}

/**
 * Récupère les détails d'un PaymentIntent depuis Stripe
 */
export async function getStripePaymentDetails(
  paymentIntentId: string,
): Promise<StripePaymentDetails | null> {
  try {
    const response = await fetch(`/api/stripe/payment-intent/${encodeURIComponent(paymentIntentId)}`, {
      method: 'GET',
    });

    if (!response.ok) {
      return null;
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error('Error fetching Stripe payment details:', error);
    return null;
  }
}

