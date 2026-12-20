/** E-mail de réinitialisation de mot de passe. */

import type { EmailTemplate } from '@/lib/types';
import { button, callout, greeting, linkFallback, paragraph, renderEmailLayout, renderEmailText } from './layout';

export function passwordResetTemplate(name: string, resetUrl: string): EmailTemplate {
  return {
    subject: 'Réinitialisation de votre mot de passe DiaspoMoney',
    html: renderEmailLayout({
      title: 'Réinitialisation de mot de passe',
      preheader: 'Créez un nouveau mot de passe. Ce lien expire dans 1 heure.',
      blocks: [
        greeting(name),
        paragraph('Vous avez demandé la réinitialisation de votre mot de passe DiaspoMoney.'),
        paragraph('Cliquez sur le bouton ci-dessous pour créer un nouveau mot de passe :'),
        button(resetUrl, 'Réinitialiser mon mot de passe'),
        linkFallback(resetUrl),
        callout(
          "<strong>Important :</strong> ce lien expire dans 1 heure. Si vous n'avez pas demandé cette réinitialisation, ignorez cet email.",
          'warning',
        ),
      ],
    }),
    text: renderEmailText(`
Réinitialisation de votre mot de passe DiaspoMoney

Bonjour ${name},

Vous avez demandé la réinitialisation de votre mot de passe DiaspoMoney.

Ouvrez ce lien pour créer un nouveau mot de passe :
${resetUrl}

Important : ce lien expire dans 1 heure.

Si vous n'avez pas demandé cette réinitialisation, ignorez cet email.`),
  };
}
