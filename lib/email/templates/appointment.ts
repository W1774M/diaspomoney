/** E-mail de confirmation ou de rappel de rendez-vous. */

import type { EmailTemplate } from '@/lib/types';
import {
  details,
  detailsText,
  greeting,
  paragraph,
  renderEmailLayout,
  renderEmailText,
  type EmailDetail,
} from './layout';

export function appointmentTemplate(
  name: string,
  provider: string,
  date: string,
  time: string,
  type: 'confirmation' | 'reminder',
): EmailTemplate {
  const confirmed = type === 'confirmation';
  const title = confirmed ? 'Rendez-vous confirmé' : 'Rappel de rendez-vous';
  const message = confirmed
    ? 'Votre rendez-vous a été confirmé avec succès !'
    : 'Rappel : vous avez un rendez-vous demain.';
  const rows: EmailDetail[] = [
    { label: 'Prestataire', value: provider },
    { label: 'Date', value: date },
    { label: 'Heure', value: time },
    confirmed
      ? { label: 'Statut', value: 'Confirmé', tone: 'success' }
      : { label: 'Statut', value: 'À venir', tone: 'warning' },
  ];

  return {
    subject: title,
    html: renderEmailLayout({
      title,
      preheader: `${provider}, ${date} à ${time}`,
      blocks: [
        greeting(name),
        paragraph(message),
        details(rows, 'Détails du rendez-vous'),
        paragraph('Merci de votre confiance !'),
      ],
    }),
    text: renderEmailText(`
${title}

Bonjour ${name},

${message}

Détails du rendez-vous :
${detailsText(rows)}

Merci de votre confiance !`),
  };
}
