/** E-mails d'échec de paiement : version client et alerte à l'équipe. */

import type { EmailTemplate } from '@/lib/types';
import { contactRows, type EmailContact } from './booking-confirmation';
import {
  button,
  callout,
  details,
  detailsText,
  escapeHtml,
  greeting,
  heading,
  link,
  linkFallback,
  list,
  paragraph,
  renderEmailLayout,
  renderEmailText,
  type EmailDetail,
} from './layout';

interface FailedBooking {
  serviceName: string;
  providerName: string;
  date: string;
  /** Montant avec sa devise. */
  price: string;
  providerAddress?: string;
}

const bookingRows = (booking: FailedBooking): EmailDetail[] => [
  { label: 'Service', value: booking.serviceName },
  { label: 'Prestataire', value: booking.providerName },
  { label: 'Date et heure', value: booking.date },
  { label: 'Montant', value: booking.price },
  ...(booking.providerAddress ? [{ label: 'Adresse du prestataire', value: booking.providerAddress }] : []),
];

const CAUSES = [
  'Une interruption temporaire de notre service de paiement',
  'Un problème de connexion',
  'Une validation bancaire en cours',
];
const NOT_CHARGED = "Rassurez-vous, votre carte n'a pas été débitée.";

export function paymentErrorTemplate(params: {
  subject: string;
  name: string;
  booking: FailedBooking;
  retryUrl: string;
  /** Motif affiché au client ; sans motif, les causes possibles sont expliquées. */
  errorMessage?: string;
  /** Expiration du lien, déjà mise en forme. */
  expiresAt?: string;
}): EmailTemplate {
  const { name, booking, retryUrl, errorMessage, expiresAt } = params;
  const rows = bookingRows(booking);
  const expiry = expiresAt
    ? `ce lien est valide pendant 15 minutes, jusqu'au ${expiresAt}. S'il expire, vous devrez refaire votre réservation.`
    : 'ce lien est valide pendant 15 minutes.';

  return {
    subject: params.subject,
    html: renderEmailLayout({
      title: 'Problème de paiement',
      subtitle: "Une erreur s'est produite lors du traitement de votre paiement",
      blocks: [
        greeting(name),
        errorMessage && callout(`<strong>Erreur :</strong> ${escapeHtml(errorMessage)}`, 'error'),
        paragraph(
          "Votre réservation n'a pas été confirmée. Vous pouvez réessayer le paiement en cliquant sur le bouton ci-dessous.",
        ),
        button(retryUrl, 'Réessayer le paiement'),
        linkFallback(retryUrl),
        callout(`<strong>Important :</strong> ${escapeHtml(expiry)}`, 'warning'),
        details(rows, 'Détails de votre réservation'),
        !errorMessage &&
          [
            heading("Que s'est-il passé ?"),
            paragraph(
              'Un problème technique temporaire a empêché le traitement de votre paiement. Cela peut être dû à :',
            ),
            list(CAUSES),
            paragraph(`<strong>${NOT_CHARGED}</strong>`),
          ].join(''),
        heading("Besoin d'aide ?"),
        paragraph(
          `Si le problème persiste, contactez-nous à ${link('mailto:contact@diaspomoney.fr', 'contact@diaspomoney.fr')}.`,
        ),
      ],
    }),
    text: renderEmailText(`
Problème de paiement

Bonjour ${name},

Une erreur s'est produite lors du traitement de votre paiement. Votre réservation n'a pas été confirmée.
${errorMessage ? `\nErreur : ${errorMessage}\n` : ''}
Réessayer le paiement :
${retryUrl}

Important : ${expiry}

Détails de votre réservation :
${detailsText(rows)}
${errorMessage ? '' : `\nCela peut être dû à :\n${CAUSES.map(cause => `- ${cause}`).join('\n')}\n${NOT_CHARGED}\n`}
Besoin d'aide ? Si le problème persiste, contactez-nous à contact@diaspomoney.fr.`),
  };
}

export function paymentErrorAlertTemplate(params: {
  booking: FailedBooking;
  errorMessage: string;
  requester: EmailContact;
  beneficiary: EmailContact;
  cardholderName?: string | undefined;
  providerId?: string | undefined;
  serviceId?: string | undefined;
}): EmailTemplate {
  const { booking, errorMessage } = params;
  const now = new Date();
  const sections: Array<{ title: string; rows: EmailDetail[] }> = [
    { title: 'Détails de la réservation', rows: bookingRows(booking) },
    { title: 'Demandeur', rows: contactRows(params.requester) },
    { title: 'Bénéficiaire', rows: contactRows(params.beneficiary) },
    {
      title: 'Détails techniques',
      rows: [
        { label: 'Statut', value: 'Échec du paiement', tone: 'error' },
        { label: "Date de l'erreur", value: now.toLocaleString('fr-FR') },
        { label: 'Horodatage', value: now.toISOString() },
        { label: 'Titulaire de la carte', value: params.cardholderName || '—' },
        { label: 'ID prestataire', value: params.providerId || '—' },
        { label: 'ID service', value: params.serviceId || '—' },
      ],
    },
  ];

  return {
    subject: `🚨 Erreur de paiement - ${booking.providerName} - DiaspoMoney`,
    html: renderEmailLayout({
      title: 'Erreur de paiement détectée',
      subtitle: "Action requise : une erreur s'est produite lors du traitement d'un paiement",
      blocks: [
        callout(`<strong>Erreur :</strong> ${escapeHtml(errorMessage)}`, 'error'),
        ...sections.map(({ title, rows }) => details(rows, title)),
      ],
    }),
    text: renderEmailText(`
Erreur de paiement détectée - action requise

Erreur : ${errorMessage}

${sections.map(({ title, rows }) => `${title} :\n${detailsText(rows)}`).join('\n\n')}`),
  };
}
