/** E-mail d'activation d'un compte créé par un administrateur. */

import type { EmailTemplate } from '@/lib/types';
import { cleanUrl } from '@/lib/utils';
import {
  button,
  greeting,
  heading,
  linkFallback,
  list,
  paragraph,
  renderEmailLayout,
  renderEmailText,
} from './layout';

export function accountActivationTemplate(name: string, activationUrl: string): EmailTemplate {
  const url = cleanUrl(activationUrl);
  const notes = [
    'Ce lien expire dans 7 jours',
    "Vous pourrez définir votre mot de passe lors de l'activation",
    'Après activation, vous pourrez vous connecter à votre espace',
  ];

  return {
    subject: `Activez votre compte DiaspoMoney, ${name} !`,
    html: renderEmailLayout({
      title: 'Activez votre compte',
      preheader: 'Votre compte DiaspoMoney a été créé : il reste à définir votre mot de passe.',
      blocks: [
        greeting(name),
        paragraph('Votre compte DiaspoMoney a été créé avec succès !'),
        paragraph('Pour activer votre compte et définir votre mot de passe, cliquez sur le bouton ci-dessous :'),
        button(url, 'Activer mon compte'),
        linkFallback(url),
        heading('Informations importantes'),
        list(notes),
        paragraph("Si vous n'avez pas créé de compte, ignorez cet email.", { muted: true }),
      ],
    }),
    text: renderEmailText(`
Activez votre compte DiaspoMoney, ${name} !

Bonjour ${name},

Votre compte DiaspoMoney a été créé avec succès !

Pour activer votre compte et définir votre mot de passe, ouvrez ce lien :
${url}

Informations importantes :
${notes.map(note => `- ${note}`).join('\n')}

Si vous n'avez pas créé de compte, ignorez cet email.`),
  };
}
