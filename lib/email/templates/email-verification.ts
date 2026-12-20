/** E-mail de vérification d'adresse. */

import type { EmailTemplate } from '@/lib/types';
import { button, linkFallback, paragraph, renderEmailLayout, renderEmailText } from './layout';

export function emailVerificationTemplate(verificationUrl: string): EmailTemplate {
  return {
    subject: 'Vérification de votre email',
    html: renderEmailLayout({
      title: 'Vérification de votre email',
      blocks: [
        paragraph('Cliquez sur le bouton ci-dessous pour vérifier votre email :'),
        button(verificationUrl, 'Vérifier mon email'),
        linkFallback(verificationUrl),
      ],
    }),
    text: renderEmailText(`Ouvrez ce lien pour vérifier votre email :\n${verificationUrl}`),
  };
}
