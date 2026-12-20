/** E-mail contenant le lien de paiement d'une commande validée. */

import type { EmailTemplate } from '@/lib/types';
import { cleanUrl } from '@/lib/utils';
import {
  amountBox,
  button,
  callout,
  details,
  detailsText,
  formatEmailAmount,
  formatEmailDate,
  greeting,
  linkFallback,
  paragraph,
  renderEmailLayout,
  renderEmailText,
  type EmailDetail,
} from './layout';

export function paymentLinkTemplate(
  name: string,
  reservationNumber: string,
  serviceName: string,
  amount: string | number,
  currency: string,
  paymentUrl: string,
): EmailTemplate {
  const total = `${formatEmailAmount(amount)} ${currency}`;
  const url = cleanUrl(paymentUrl);
  const rows: EmailDetail[] = [
    { label: 'Numéro de réservation', value: reservationNumber },
    { label: 'Date de la demande', value: formatEmailDate({ time: true }) },
    { label: 'Service', value: serviceName },
    { label: 'Statut', value: 'En attente de paiement', tone: 'warning' },
  ];
  const expiry =
    'Ce lien de paiement est valable pendant 7 jours. Après cette date, il expirera et vous devrez demander un nouveau lien.';

  return {
    subject: `Paiement de votre commande ${reservationNumber} - DiaspoMoney`,
    html: renderEmailLayout({
      title: 'Paiement de votre commande',
      subtitle: 'Finalisez votre réservation en effectuant le paiement',
      blocks: [
        greeting(name),
        paragraph(
          'Votre commande a été validée par notre équipe. Pour finaliser votre réservation, effectuez le paiement en cliquant sur le bouton ci-dessous.',
        ),
        amountBox('Montant à payer', total),
        button(url, 'Payer maintenant'),
        linkFallback(url),
        callout(`<strong>Important :</strong> ${expiry}`, 'warning'),
        details(rows, 'Récapitulatif de votre commande'),
      ],
    }),
    text: renderEmailText(`
Paiement de votre commande ${reservationNumber}

Bonjour ${name},

Votre commande a été validée par notre équipe. Pour finaliser votre réservation, veuillez effectuer le paiement.

Montant à payer : ${total}
Lien de paiement : ${url}

Important : ${expiry}

Récapitulatif de votre commande :
${detailsText(rows)}`),
  };
}
