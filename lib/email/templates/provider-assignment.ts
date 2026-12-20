/** E-mail d'attribution d'une réservation à un prestataire externe (sans compte). */

import type { EmailTemplate } from '@/lib/types';
import {
  details,
  detailsText,
  escapeHtml,
  greeting,
  heading,
  link,
  paragraph,
  renderEmailLayout,
  renderEmailText,
} from './layout';

export function providerAssignmentTemplate(params: {
  providerName?: string;
  reservationNumber: string;
  serviceName: string;
  appointmentDate?: string;
  appointmentTime?: string;
  clientName?: string;
  clientEmail?: string;
  clientPhone?: string;
  beneficiaryName?: string;
  beneficiaryPhone?: string;
  notes?: string;
}): EmailTemplate {
  const providerName = params.providerName?.trim() || 'Prestataire';
  const appointment =
    [params.appointmentDate, params.appointmentTime].filter(Boolean).join(' à ') || 'À planifier';
  const booking = [
    { label: 'Réservation', value: params.reservationNumber },
    { label: 'Service', value: params.serviceName },
    { label: 'Rendez-vous', value: appointment },
  ];
  const client = [
    { label: 'Nom', value: params.clientName || '—' },
    { label: 'Email', value: params.clientEmail || '—' },
    { label: 'Téléphone', value: params.clientPhone || '—' },
  ];
  const beneficiary = [
    { label: 'Nom', value: params.beneficiaryName || '—' },
    { label: 'Téléphone', value: params.beneficiaryPhone || '—' },
  ];

  return {
    subject: `Nouvelle réservation à prendre en charge : ${params.reservationNumber} - DiaspoMoney`,
    html: renderEmailLayout({
      title: 'Nouvelle réservation attribuée',
      preheader: `${params.serviceName} : ${appointment}`,
      blocks: [
        greeting(providerName),
        paragraph(
          "Une réservation vous a été attribuée par l'équipe DiaspoMoney. Voici les informations nécessaires pour la prendre en charge.",
        ),
        details(booking),
        details(client, 'Client'),
        details(beneficiary, 'Bénéficiaire'),
        params.notes && heading('Notes') + paragraph(escapeHtml(params.notes).replace(/\n/g, '<br>')),
        paragraph(
          `Si vous avez besoin d'informations complémentaires, répondez à cet email ou contactez-nous à ${link('mailto:contact@diaspomoney.fr', 'contact@diaspomoney.fr')}.`,
          { muted: true },
        ),
      ],
    }),
    text: renderEmailText(`
Nouvelle réservation attribuée - DiaspoMoney

Bonjour ${providerName},

Une réservation vous a été attribuée par l'équipe DiaspoMoney.

${detailsText(booking)}

Client :
${detailsText(client)}

Bénéficiaire :
${detailsText(beneficiary)}
${params.notes ? `\nNotes : ${params.notes}` : ''}`),
  };
}
