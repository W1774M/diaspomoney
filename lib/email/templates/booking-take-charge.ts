/** E-mail annonçant la prise en charge d'une commande par l'équipe. */

import type { EmailTemplate } from '@/lib/types';
import {
  button,
  details,
  detailsText,
  emailAppUrl,
  formatEmailAmount,
  formatEmailDate,
  greeting,
  heading,
  paragraph,
  renderEmailLayout,
  renderEmailText,
  type EmailDetail,
} from './layout';

export function bookingTakeChargeTemplate(
  name: string,
  reservationNumber: string,
  serviceName: string,
  amount?: string | number,
  currency?: string,
): EmailTemplate {
  const rows: EmailDetail[] = [
    { label: 'Numéro de réservation', value: reservationNumber },
    { label: 'Date de confirmation', value: formatEmailDate({ time: true }) },
    { label: 'Service', value: serviceName },
    ...(amount ? [{ label: 'Montant', value: `${formatEmailAmount(amount)} ${currency || '€'}` }] : []),
    { label: 'Statut', value: 'Confirmée', tone: 'success' },
  ];
  const bookingsUrl = `${emailAppUrl()}/dashboard/bookings`;

  return {
    subject: `Votre commande ${reservationNumber} a été prise en charge - DiaspoMoney`,
    html: renderEmailLayout({
      title: 'Commande prise en charge',
      subtitle: 'Votre commande a été confirmée par notre équipe',
      blocks: [
        greeting(name),
        paragraph(
          'Nous avons le plaisir de vous informer que votre commande a été prise en charge et confirmée par notre équipe.',
        ),
        details(rows, 'Détails de votre commande'),
        heading('Prochaines étapes'),
        paragraph(
          "Votre commande est maintenant en cours de traitement. Notre équipe va procéder à l'exécution de votre demande.",
        ),
        paragraph("Vous serez informé(e) de l'avancement de votre commande par email."),
        button(bookingsUrl, 'Voir mes commandes'),
      ],
    }),
    text: renderEmailText(`
Commande prise en charge - ${reservationNumber}

Bonjour ${name},

Nous avons le plaisir de vous informer que votre commande a été prise en charge et confirmée par notre équipe.

Détails de votre commande :
${detailsText(rows)}

Prochaines étapes :
Votre commande est maintenant en cours de traitement. Notre équipe va procéder à l'exécution de votre demande.
Vous serez informé(e) de l'avancement de votre commande par email.

Voir vos commandes :
${bookingsUrl}`),
  };
}
