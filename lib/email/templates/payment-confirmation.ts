/** E-mail de confirmation de paiement. */

import type { EmailTemplate } from '@/lib/types';
import {
  amountBox,
  button,
  details,
  emailAppUrl,
  formatEmailAmount,
  formatEmailDate,
  greeting,
  link,
  paragraph,
  renderEmailLayout,
  renderEmailText,
} from './layout';

export function paymentConfirmationTemplate(
  name: string,
  amount: string | number,
  currency: string,
  service: string,
): EmailTemplate {
  const total = `${formatEmailAmount(amount)} ${currency}`;
  const paymentDate = formatEmailDate({ time: true });
  const bookingsUrl = `${emailAppUrl()}/dashboard/bookings`;

  return {
    subject: `Confirmation de paiement - ${service}`,
    html: renderEmailLayout({
      title: 'Paiement confirmé',
      preheader: `Votre paiement de ${total} a été traité avec succès.`,
      blocks: [
        greeting(name),
        paragraph('Votre paiement a été traité avec succès ! Nous vous remercions pour votre confiance.'),
        amountBox('Montant payé', total),
        details(
          [
            { label: 'Service', value: service },
            { label: 'Date', value: paymentDate },
            { label: 'Statut', value: 'Confirmé', tone: 'success' },
          ],
          'Détails du paiement',
        ),
        paragraph(
          'Vous pouvez maintenant accéder à votre service. Un reçu détaillé est disponible dans votre espace client.',
        ),
        button(bookingsUrl, 'Voir mes commandes'),
        paragraph(
          `Une question concernant ce paiement ? ${link('mailto:contact@diaspomoney.fr', 'Contactez notre support')}.`,
          { muted: true },
        ),
      ],
    }),
    text: renderEmailText(`
Confirmation de paiement - ${service}

Bonjour ${name},

Votre paiement a été traité avec succès ! Nous vous remercions pour votre confiance.

Détails du paiement :
- Service : ${service}
- Montant : ${total}
- Date : ${paymentDate}
- Statut : Confirmé

Vous pouvez maintenant accéder à votre service. Un reçu détaillé est disponible dans votre espace client.

Voir vos commandes :
${bookingsUrl}

Une question concernant ce paiement ? Écrivez-nous à contact@diaspomoney.fr.`),
  };
}
