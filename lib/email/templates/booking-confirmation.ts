/** E-mail de confirmation de réservation payée (client et copie à l'équipe). */

import type { EmailTemplate } from '@/lib/types';
import {
  button,
  details,
  detailsText,
  greeting,
  heading,
  list,
  paragraph,
  renderEmailLayout,
  renderEmailText,
  type EmailDetail,
} from './layout';

export interface EmailContact {
  name: string;
  phone?: string | undefined;
  email?: string | undefined;
}

export const contactRows = (contact: EmailContact): EmailDetail[] => [
  { label: 'Nom', value: contact.name },
  { label: 'Téléphone', value: contact.phone || '—' },
  ...(contact.email ? [{ label: 'Email', value: contact.email }] : []),
];

const INSTRUCTIONS = [
  "Présentez-vous 10 minutes avant l'heure du rendez-vous",
  "Apportez une pièce d'identité",
  "Annulation gratuite possible jusqu'à 24h avant le rendez-vous",
  'En cas de problème, contactez-nous au support',
];

export function bookingConfirmationTemplate(params: {
  name: string;
  reservationNumber: string;
  serviceName: string;
  providerName: string;
  date: string;
  /** Montant avec sa devise. */
  price: string;
  paymentRef?: string;
  cardholderName?: string | undefined;
  providerAddress?: string;
  requester?: EmailContact;
  beneficiary?: EmailContact;
  accountUrl?: string;
  /** Ajoute les consignes de présentation au rendez-vous. */
  withInstructions?: boolean;
}): EmailTemplate {
  const sections: Array<{ title: string; rows: EmailDetail[] }> = [
    {
      title: 'Détails de la réservation',
      rows: [
        { label: 'Numéro de réservation', value: params.reservationNumber },
        { label: 'Service', value: params.serviceName },
        { label: 'Prestataire', value: params.providerName },
        { label: 'Date et heure', value: params.date },
        ...(params.providerAddress ? [{ label: 'Adresse du prestataire', value: params.providerAddress }] : []),
      ],
    },
    {
      title: 'Paiement',
      rows: [
        { label: 'Montant', value: params.price },
        ...(params.cardholderName ? [{ label: 'Titulaire de la carte', value: params.cardholderName }] : []),
        ...(params.paymentRef ? [{ label: 'Référence de paiement', value: params.paymentRef }] : []),
        { label: 'Statut', value: 'Paiement confirmé', tone: 'success' },
      ],
    },
    ...(params.requester ? [{ title: 'Demandeur', rows: contactRows(params.requester) }] : []),
    ...(params.beneficiary ? [{ title: 'Bénéficiaire', rows: contactRows(params.beneficiary) }] : []),
  ];

  return {
    subject: `Confirmation de réservation - ${params.reservationNumber} - DiaspoMoney`,
    html: renderEmailLayout({
      title: 'Confirmation de réservation',
      subtitle: 'Votre réservation a été confirmée avec succès !',
      blocks: [
        greeting(params.name),
        paragraph('Voici le récapitulatif de votre réservation.'),
        ...sections.map(({ title, rows }) => details(rows, title)),
        params.withInstructions && heading('Informations importantes') + list(INSTRUCTIONS),
        params.accountUrl && button(params.accountUrl, 'Accéder à mon espace client'),
      ],
    }),
    text: renderEmailText(`
Confirmation de réservation - ${params.reservationNumber}

Bonjour ${params.name},

Votre réservation a été confirmée avec succès !

${sections.map(({ title, rows }) => `${title} :\n${detailsText(rows)}`).join('\n\n')}
${params.withInstructions ? `\nInformations importantes :\n${INSTRUCTIONS.map(item => `- ${item}`).join('\n')}\n` : ''}${params.accountUrl ? `\nVotre espace client : ${params.accountUrl}` : ''}`),
  };
}
