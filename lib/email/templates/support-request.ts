/** E-mail interne : demande reçue depuis la page /support. */

import type { EmailTemplate } from '@/lib/types';
import { details, detailsText, escapeHtml, heading, paragraph, renderEmailLayout, renderEmailText, type EmailDetail } from './layout';

export function supportRequestTemplate(subject: string, rows: EmailDetail[], message: string): EmailTemplate {
  return {
    subject,
    html: renderEmailLayout({
      title: 'Demande de support',
      subtitle: 'Reçue depuis la page /support',
      blocks: [
        details(rows),
        heading('Message'),
        paragraph(escapeHtml(message).replace(/\r?\n/g, '<br>')),
        paragraph('Répondez directement à cet e-mail pour écrire au demandeur.', { muted: true }),
      ],
    }),
    text: renderEmailText(`Demande de support (page /support)\n${detailsText(rows)}\n\n${message}`),
  };
}
