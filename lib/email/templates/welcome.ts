/** E-mail de bienvenue, envoyé à l'inscription : activation du compte. */

import type { EmailTemplate } from '@/lib/types';
import { cleanUrl } from '@/lib/utils';
import { button, callout, greeting, linkFallback, paragraph, renderEmailLayout, renderEmailText } from './layout';

export function welcomeTemplate(
  name: string,
  verificationUrl: string,
  loginUrl?: string,
): EmailTemplate {
  const activationUrl = cleanUrl(verificationUrl);
  const dashboardUrl = loginUrl ? cleanUrl(loginUrl) : undefined;

  return {
    subject: `Bienvenue sur DiaspoMoney, ${name} !`,
    html: renderEmailLayout({
      title: 'Bienvenue sur DiaspoMoney !',
      preheader: 'Activez votre compte pour commencer.',
      blocks: [
        greeting(name),
        paragraph(
          'Merci de vous être inscrit sur DiaspoMoney, la plateforme qui connecte les résidents européens aux services africains.',
        ),
        paragraph('Pour activer votre compte, cliquez sur le bouton ci-dessous :'),
        button(activationUrl, 'Activer mon compte'),
        dashboardUrl && button(dashboardUrl, 'Accéder à mon Dashboard', 'outline'),
        linkFallback(activationUrl),
        callout('<strong>Important :</strong> ce lien expire dans 7 jours.', 'warning'),
        paragraph("Si vous n'avez pas créé de compte, ignorez cet email.", { muted: true }),
      ],
    }),
    text: renderEmailText(`
Bienvenue sur DiaspoMoney, ${name} !

Merci de vous être inscrit sur DiaspoMoney, la plateforme qui connecte les résidents européens aux services africains.

Pour activer votre compte, ouvrez ce lien :
${activationUrl}
${dashboardUrl ? `\nAccéder à votre Dashboard : ${dashboardUrl}\n` : ''}
Important : ce lien expire dans 7 jours.

Si vous n'avez pas créé de compte, ignorez cet email.`),
  };
}
