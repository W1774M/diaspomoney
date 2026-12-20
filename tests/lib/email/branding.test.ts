// @vitest-environment node
/** Charte commune à tous les e-mails, et mise en forme des notifications in-app par e-mail. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  accountActivationTemplate,
  appointmentTemplate,
  bookingConfirmationTemplate,
  bookingTakeChargeTemplate,
  emailVerificationTemplate,
  feedbackRequestTemplate,
  invoiceTemplate,
  notificationHtml,
  passwordResetTemplate,
  paymentConfirmationTemplate,
  paymentErrorAlertTemplate,
  paymentErrorTemplate,
  paymentLinkTemplate,
  providerAssignmentTemplate,
  roadmapSubscriptionTemplate,
  supportRequestTemplate,
  welcomeTemplate,
} from '@/lib/email/templates';

const XSS = '<img src=x onerror=alert(1)>';
const LINK = 'https://app.test/x?a=1&b=2';
const booking = { serviceName: XSS, providerName: XSS, date: '20/12/2026', price: '50 €', providerAddress: XSS };
const contact = { name: XSS, phone: XSS, email: XSS };

const emails: Array<[string, () => { html: string; text: string }]> = [
  ['bienvenue', () => welcomeTemplate(XSS, LINK, LINK)],
  ['activation', () => accountActivationTemplate(XSS, LINK)],
  ['mot de passe', () => passwordResetTemplate(XSS, LINK)],
  ['vérification', () => emailVerificationTemplate(LINK)],
  ['paiement confirmé', () => paymentConfirmationTemplate(XSS, 50, 'EUR', XSS)],
  ['lien de paiement', () => paymentLinkTemplate(XSS, 'RES-1', XSS, 50, 'EUR', LINK)],
  ['prise en charge', () => bookingTakeChargeTemplate(XSS, 'RES-1', XSS, 50)],
  ['avis', () => feedbackRequestTemplate(XSS, 'RES-1', XSS, LINK)],
  ['rendez-vous', () => appointmentTemplate(XSS, XSS, '20/12/2026', '10:00', 'confirmation')],
  ['rappel', () => appointmentTemplate(XSS, XSS, '20/12/2026', '10:00', 'reminder')],
  ['prestataire', () => providerAssignmentTemplate({ providerName: XSS, reservationNumber: 'RES-1', serviceName: XSS, notes: XSS })],
  ['facture', () => invoiceTemplate({ name: XSS, invoiceNumber: XSS, issueDate: '20/12/2026', dueDate: '30/12/2026', status: XSS, amount: '50 €' })],
  ['réservation', () => bookingConfirmationTemplate({ name: XSS, reservationNumber: 'RES-1', ...booking, paymentRef: 'pi_1', cardholderName: XSS, requester: contact, beneficiary: { name: XSS }, accountUrl: LINK, withInstructions: true })],
  ['réservation minimale', () => bookingConfirmationTemplate({ name: XSS, reservationNumber: 'RES-1', serviceName: 'S', providerName: 'P', date: 'd', price: '1 €' })],
  ['échec avec motif', () => paymentErrorTemplate({ subject: 's', name: XSS, booking, retryUrl: LINK, errorMessage: XSS })],
  ['échec sans motif', () => paymentErrorTemplate({ subject: 's', name: XSS, booking, retryUrl: LINK, expiresAt: '20/12/2026 10:15' })],
  ['alerte équipe', () => paymentErrorAlertTemplate({ booking, errorMessage: XSS, requester: contact, beneficiary: contact })],
  ['roadmap', () => roadmapSubscriptionTemplate()],
  ['support', () => supportRequestTemplate('s', [{ label: 'E-mail', value: XSS }], XSS)],
];

/** Couleurs des anciens gabarits : bleu, violets, vert d'en-tête, dégradés. */
const OLD_STYLE = /#2563eb|#1e40af|#667eea|#764ba2|#7c3aed|#059669|linear-gradient/i;

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.test/');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function expectBranded(html: string) {
  expect(html).toContain('src="https://app.test/img/diaspo/logo-email.png"');
  expect(html).toContain('border-top:4px solid #F97015');
  expect(html).toContain(`© ${new Date().getFullYear()} DiaspoMoney`);
  expect(html).not.toMatch(OLD_STYLE);
  expect(html).not.toContain('<img src=x');
  expect(html).not.toContain('undefined');
}

describe('charte des e-mails', () => {
  it.each(emails)('%s : logo, couleurs, signature et données échappées', (_name, render) => {
    const { html, text } = render();
    expectBranded(html);
    expect(text).not.toContain('undefined');
    expect(text).toContain('--\nDiaspoMoney');
  });

  it('prend le logo du site public quand l’application tourne en local ou sans adresse', () => {
    for (const url of ['http://localhost:3000', '']) {
      vi.stubEnv('NEXT_PUBLIC_APP_URL', url);
      expect(notificationHtml('s', 'c')).toContain('src="https://diaspomoney.fr/img/diaspo/logo-email.png"');
    }
  });

  it('affiche le statut d’une facture en français', () => {
    const base = { name: 'Awa', invoiceNumber: 'F1', issueDate: 'd', amount: '1 €' };
    expect(invoiceTemplate({ ...base, status: 'paid' }).html).toContain('Payée');
    expect(invoiceTemplate({ ...base, status: 'pending' }).text).toContain('En attente');
  });
});

describe('notificationHtml', () => {
  it('habille la notification à la charte et échappe son contenu', () => {
    expectBranded(notificationHtml(XSS, `Bonjour ${XSS},\n\n- Titre: ${XSS}`));
  });

  it('met les lignes « - Libellé: valeur » en tableau et le lien final en bouton', () => {
    const html = notificationHtml(
      'Nouvelle mission',
      'Bonjour Dr Bah,\n\nUne mission.\n- Service: Consultation\n- Heure: 10:30\n- Date: \nMerci.\n\nAccédez à vos réservations: https://app.test/dashboard/bookings',
    );
    expect(html).toContain('>Service</td>');
    expect(html).toContain('>10:30</td>');
    expect(html).toContain('>—</td>');
    expect(html).toContain('>Merci.</p>');
    expect(html).toMatch(/href="https:\/\/app\.test\/dashboard\/bookings"[^>]*>Accédez à vos réservations<\/a>/);
  });

  it('détache l’action de la phrase qui la précède et la nomme clairement', () => {
    const status = notificationHtml('s', 'La mission du 20/12 à 10:30 est « Terminée ». Détails : https://app.test/d');
    expect(status).toContain('>La mission du 20/12 à 10:30 est « Terminée ».</p>');
    expect(status).toContain('>Voir les détails</a>');

    const csm = notificationHtml('s', 'Suivi dans Candidatures ; fiche : https://app.test/p/1');
    expect(csm).toContain('>Suivi dans Candidatures.</p>');
    expect(csm).toContain('>Voir la fiche</a>');

    const kyc = notificationHtml('s', '👉 Complétez votre vérification : https://diaspomoney.fr/dashboard');
    expect(kyc).toContain('>Complétez votre vérification</a>');
  });

  it('ne crée jamais de bouton vers un autre site ni vers une adresse invalide', () => {
    for (const url of ['https://app.test.pirate.com/x', 'https://pirate.com', 'https://[']) {
      const html = notificationHtml('s', `Cliquez ici : ${url}`);
      expect(html).not.toContain(`href="${url}`);
      expect(html).toContain(`Cliquez ici : ${url}`);
    }
  });
});
