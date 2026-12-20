/** E-mail confirmant l'inscription aux nouveautés (page roadmap). */

import type { EmailTemplate } from '@/lib/types';
import { list, paragraph, renderEmailLayout, renderEmailText } from './layout';

const FEATURES = [
  'Application mobile (iOS et Android)',
  'API développeurs',
  'Extension vers de nouveaux pays',
  'Notifications avancées',
];

export function roadmapSubscriptionTemplate(): EmailTemplate {
  return {
    subject: 'Bienvenue dans les notifications de roadmap DiaspoMoney',
    html: renderEmailLayout({
      title: 'Inscription confirmée !',
      preheader: 'Vous serez informé en priorité des prochaines fonctionnalités.',
      blocks: [
        paragraph('Bonjour,'),
        paragraph(
          'Merci de vous être inscrit pour recevoir les notifications sur les nouveautés de <strong>DiaspoMoney</strong> !',
        ),
        paragraph('Vous serez informé en priorité des prochaines fonctionnalités :'),
        list(FEATURES),
        paragraph('Restez connecté pour ne rien manquer !'),
        paragraph("L'équipe DiaspoMoney"),
        paragraph("Si vous n'avez pas demandé cette inscription, vous pouvez ignorer cet email.", { muted: true }),
      ],
    }),
    text: renderEmailText(`
Bonjour,

Merci de vous être inscrit pour recevoir les notifications sur les nouveautés de DiaspoMoney !

Vous serez informé en priorité des prochaines fonctionnalités :
${FEATURES.map(feature => `- ${feature}`).join('\n')}

Restez connecté pour ne rien manquer !
L'équipe DiaspoMoney

Si vous n'avez pas demandé cette inscription, vous pouvez ignorer cet email.`),
  };
}
