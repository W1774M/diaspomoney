/** E-mail accompagnant une facture PDF en pièce jointe. */

import type { EmailTemplate } from '@/lib/types';
import {
  amountBox,
  details,
  detailsText,
  escapeHtml,
  greeting,
  paragraph,
  renderEmailLayout,
  renderEmailText,
  type EmailDetail,
} from './layout';

const STATUS: Record<string, Pick<EmailDetail, 'value' | 'tone'>> = {
  paid: { value: 'Payée', tone: 'success' },
  pending: { value: 'En attente', tone: 'warning' },
};

export function invoiceTemplate(params: {
  name: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate?: string | undefined;
  status: string;
  /** Montant avec sa devise. */
  amount: string;
}): EmailTemplate {
  const { name, invoiceNumber, amount } = params;
  const rows: EmailDetail[] = [
    { label: 'Numéro de facture', value: invoiceNumber },
    { label: "Date d'émission", value: params.issueDate },
    ...(params.dueDate ? [{ label: "Date d'échéance", value: params.dueDate }] : []),
    { label: 'Statut', ...(STATUS[params.status] ?? { value: params.status }) },
  ];

  return {
    subject: `Facture ${invoiceNumber} - DiaspoMoney`,
    html: renderEmailLayout({
      title: 'Votre facture',
      preheader: `Facture ${invoiceNumber} : ${amount}`,
      blocks: [
        greeting(name),
        paragraph(
          `Vous trouverez ci-joint votre facture <strong>${escapeHtml(invoiceNumber)}</strong>, au format PDF.`,
        ),
        amountBox('Montant total', amount),
        details(rows, 'Détails de la facture'),
        paragraph("Si vous avez des questions concernant cette facture, n'hésitez pas à nous contacter."),
        paragraph("Cordialement,<br>L'équipe DiaspoMoney"),
        paragraph('Cet email a été envoyé automatiquement, merci de ne pas y répondre.', { muted: true }),
      ],
    }),
    text: renderEmailText(`
Votre facture ${invoiceNumber} - DiaspoMoney

Bonjour ${name},

Vous trouverez ci-joint votre facture ${invoiceNumber}, au format PDF.

Détails de la facture :
${detailsText(rows)}
- Montant total : ${amount}

Si vous avez des questions concernant cette facture, n'hésitez pas à nous contacter.

Cordialement,
L'équipe DiaspoMoney

Cet email a été envoyé automatiquement, merci de ne pas y répondre.`),
  };
}
