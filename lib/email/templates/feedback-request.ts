/** E-mail demandant un avis sur une prestation terminée. */

import type { EmailTemplate } from '@/lib/types';
import { cleanUrl } from '@/lib/utils';
import {
  button,
  callout,
  details,
  detailsText,
  formatEmailDate,
  greeting,
  linkFallback,
  list,
  paragraph,
  renderEmailLayout,
  renderEmailText,
} from './layout';

export function feedbackRequestTemplate(
  name: string,
  reservationNumber: string,
  serviceName: string,
  feedbackUrl: string,
): EmailTemplate {
  const url = cleanUrl(feedbackUrl);
  const rows = [
    { label: 'Numéro de réservation', value: reservationNumber },
    { label: 'Service', value: serviceName },
    { label: 'Date de la demande', value: formatEmailDate() },
  ];
  const steps = ['Noter la prestation de 0 à 5 étoiles', 'Laisser un commentaire sur votre expérience'];
  const intro =
    'Prenez quelques instants pour partager votre expérience et nous aider à améliorer nos services.';
  const note =
    "Vous n'avez pas besoin d'être connecté pour donner votre avis. Ce lien est personnel et sécurisé.";

  return {
    subject: `Votre avis sur la prestation ${reservationNumber} - DiaspoMoney`,
    html: renderEmailLayout({
      title: 'Votre avis nous intéresse',
      preheader: intro,
      blocks: [
        greeting(name),
        paragraph('Nous espérons que vous avez été satisfait(e) de la prestation que vous avez reçue.'),
        callout(`<strong>Votre avis est précieux pour nous !</strong><br>${intro}`),
        details(rows),
        button(url, 'Donner mon avis'),
        linkFallback(url),
        paragraph('Dans ce formulaire, vous pourrez :'),
        list(steps),
        paragraph(`<strong>Note importante :</strong> ${note}`, { muted: true }),
      ],
    }),
    text: renderEmailText(`
Bonjour ${name},

Nous espérons que vous avez été satisfait(e) de la prestation que vous avez reçue.

Votre avis est précieux pour nous ! ${intro}

Détails de la prestation :
${detailsText(rows)}

Pour donner votre avis, ouvrez ce lien :
${url}

Vous pourrez :
${steps.map(step => `- ${step}`).join('\n')}

Note importante : ${note}`),
  };
}
