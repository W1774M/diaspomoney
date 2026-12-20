/**
 * Mise en page commune à TOUS les e-mails DiaspoMoney (charte du site : styles/globals.css,
 * tailwind.config.mjs, pied de page du site).
 *
 * Contraintes des messageries : tableaux et styles en ligne (Gmail et Outlook ignorent flex,
 * les variables CSS et une partie des <style>), couleurs en hexadécimal, logo en PNG
 * (Outlook n'affiche pas le WebP).
 *
 * Échappement : les blocs échappent les textes qu'ils reçoivent. Seuls `paragraph`, `callout`
 * et `list` acceptent du HTML : y passer toute donnée variable dans `escapeHtml`.
 */

import { LEGAL_ENTITY } from '@/lib/legal/company';
import { cleanUrl } from '@/lib/utils';

/** Équivalents hexadécimaux des jetons du site (brand-*, stone-*). */
export const EMAIL_COLORS = {
  /** Orange du logo : décor uniquement (contraste insuffisant pour du texte). */
  brand: '#F97015',
  /** brand-600 : fond des boutons, texte blanc dessus. */
  primary: '#C25100',
  /** brand-700 : liens et titres de section. */
  link: '#A84600',
  brandSoft: '#FFF3EB',
  brandBorder: '#FFCCA8',
  text: '#1C1917',
  muted: '#57534E',
  border: '#E7E5E4',
  page: '#FDF8F3',
  surface: '#FFFFFF',
} as const;

const TONES = {
  brand: { background: EMAIL_COLORS.brandSoft, border: EMAIL_COLORS.brand, text: EMAIL_COLORS.text },
  success: { background: '#DCFCE7', border: '#16A34A', text: '#166534' },
  warning: { background: '#FEF3C7', border: '#D97706', text: '#92400E' },
  error: { background: '#FEE2E2', border: '#DC2626', text: '#991B1B' },
} as const;

export type EmailTone = keyof typeof TONES;

const FONT = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const FONT_TITLE = `'Plus Jakarta Sans', ${FONT}`;
const TAGLINE = "Transférez des services, pas de l'argent, pour une économie durable.";
const ADDRESS = 'Seine Innopolis, 76140 Le Petit-Quevilly, France';

/** Échappe un texte pour le HTML et pour un attribut entre guillemets doubles. */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Adresse de l'application, sans barre finale ; le site public à défaut. */
export function emailAppUrl(): string {
  return cleanUrl(process.env['NEXT_PUBLIC_APP_URL'] || LEGAL_ENTITY.website).replace(/\/+$/, '');
}

/** Une image servie par localhost serait invisible dans une messagerie : site public à la place. */
function logoUrl(): string {
  const base = emailAppUrl();
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(base);
  return `${isLocal ? LEGAL_ENTITY.website : base}/img/diaspo/logo-email.png`;
}

// ---- Blocs ----

export function paragraph(html: string, options: { muted?: boolean } = {}): string {
  const style = options.muted
    ? `color:${EMAIL_COLORS.muted};font-size:14px`
    : `color:${EMAIL_COLORS.text};font-size:16px`;
  return `<p style="margin:0 0 16px;line-height:1.6;${style}">${html}</p>`;
}

export const greeting = (name: string): string => paragraph(`Bonjour ${escapeHtml(name)},`);

export function heading(text: string): string {
  return `<h2 style="margin:28px 0 12px;font-family:${FONT_TITLE};font-size:18px;line-height:1.3;font-weight:700;color:${EMAIL_COLORS.link}">${escapeHtml(text)}</h2>`;
}

export function link(url: string, label: string): string {
  return `<a href="${escapeHtml(url)}" style="color:${EMAIL_COLORS.link};text-decoration:underline">${escapeHtml(label)}</a>`;
}

export function list(itemsHtml: string[]): string {
  const items = itemsHtml.map(item => `<li style="margin:0 0 6px">${item}</li>`).join('');
  return `<ul style="margin:0 0 16px;padding:0 0 0 20px;font-size:16px;line-height:1.6;color:${EMAIL_COLORS.text}">${items}</ul>`;
}

export interface EmailDetail {
  label: string;
  value: unknown;
  /** Affiche la valeur en pastille de couleur (statuts). */
  tone?: EmailTone;
}

/** Tableau libellé / valeur ; titre facultatif. */
export function details(rows: EmailDetail[], title?: string): string {
  const cells = rows
    .map(({ label, value, tone }, index) => {
      const line = index === 0 ? '' : `border-top:1px solid ${EMAIL_COLORS.border};`;
      const content = tone
        ? `<span style="display:inline-block;padding:4px 12px;border-radius:999px;font-size:14px;background-color:${TONES[tone].background};color:${TONES[tone].text}">${escapeHtml(value)}</span>`
        : escapeHtml(value);
      return `<tr>
          <td style="${line}padding:10px 12px 10px 0;width:40%;font-size:14px;line-height:1.5;color:${EMAIL_COLORS.muted};vertical-align:top">${escapeHtml(label)}</td>
          <td style="${line}padding:10px 0;font-size:15px;line-height:1.5;font-weight:600;color:${EMAIL_COLORS.text};vertical-align:top;word-break:break-word">${content}</td>
        </tr>`;
    })
    .join('');
  return `${title ? heading(title) : ''}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;border-top:1px solid ${EMAIL_COLORS.border};border-bottom:1px solid ${EMAIL_COLORS.border}">${cells}</table>`;
}

/** Version texte des mêmes lignes. */
export const detailsText = (rows: EmailDetail[]): string =>
  rows.map(({ label, value }) => `- ${label} : ${value}`).join('\n');

export function callout(html: string, tone: EmailTone = 'brand'): string {
  const { background, border, text } = TONES[tone];
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px"><tr>
        <td style="padding:14px 16px;border-left:4px solid ${border};border-radius:8px;background-color:${background};color:${text};font-size:15px;line-height:1.6">${html}</td>
      </tr></table>`;
}

export function amountBox(label: string, amount: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px"><tr>
        <td align="center" style="padding:20px;border:1px solid ${EMAIL_COLORS.brandBorder};border-radius:12px;background-color:${EMAIL_COLORS.brandSoft}">
          <div style="font-size:14px;line-height:1.5;color:${EMAIL_COLORS.muted}">${escapeHtml(label)}</div>
          <div style="font-family:${FONT_TITLE};font-size:30px;line-height:1.3;font-weight:700;color:${EMAIL_COLORS.link}">${escapeHtml(amount)}</div>
        </td>
      </tr></table>`;
}

/** Le fond est aussi porté par la cellule : Outlook ignore le padding des liens. */
export function button(url: string, label: string, variant: 'primary' | 'outline' = 'primary'): string {
  const colors =
    variant === 'primary'
      ? { background: EMAIL_COLORS.primary, text: '#FFFFFF' }
      : { background: EMAIL_COLORS.surface, text: EMAIL_COLORS.link };
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 16px"><tr>
        <td align="center" bgcolor="${colors.background}" style="border:1px solid ${EMAIL_COLORS.primary};border-radius:8px;background-color:${colors.background}">
          <a href="${escapeHtml(url)}" style="display:inline-block;padding:13px 28px;font-family:${FONT};font-size:16px;line-height:1.4;font-weight:600;color:${colors.text};text-decoration:none">${escapeHtml(label)}</a>
        </td>
      </tr></table>`;
}

/** Lien en clair, pour les messageries qui n'affichent pas le bouton. */
export function linkFallback(url: string): string {
  const safe = escapeHtml(url);
  return `<p style="margin:8px 0 20px;font-size:13px;line-height:1.6;color:${EMAIL_COLORS.muted}">Si le bouton ne fonctionne pas, copiez et collez ce lien dans votre navigateur :<br><a href="${safe}" style="color:${EMAIL_COLORS.link};word-break:break-all">${safe}</a></p>`;
}

// ---- Page ----

export interface EmailLayoutOptions {
  title: string;
  subtitle?: string;
  /** Texte d'aperçu dans la boîte de réception ; à défaut le sous-titre, sinon le titre. */
  preheader?: string;
  /** Blocs déjà rendus ; les valeurs vides sont ignorées. */
  blocks: Array<string | false | null | undefined>;
}

export function renderEmailLayout({ title, subtitle, preheader, blocks }: EmailLayoutOptions): string {
  const site = LEGAL_ENTITY.website;
  const footerLink = (url: string, label: string) =>
    `<a href="${url}" style="color:${EMAIL_COLORS.link};text-decoration:none;white-space:nowrap">${label}</a>`;
  const separator = ' &nbsp;·&nbsp; ';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light">
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:${EMAIL_COLORS.page};font-family:${FONT}">
  <div style="display:none;max-height:0;overflow:hidden">${escapeHtml(preheader || subtitle || title)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${EMAIL_COLORS.page}" style="background-color:${EMAIL_COLORS.page}"><tr>
    <td align="center" style="padding:24px 12px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;border:1px solid ${EMAIL_COLORS.border};border-top:4px solid ${EMAIL_COLORS.brand};border-radius:12px;background-color:${EMAIL_COLORS.surface};font-family:${FONT}">
        <tr><td align="center" style="padding:24px 24px 0">
          <a href="${site}" style="font-size:22px;font-weight:700;color:${EMAIL_COLORS.text};text-decoration:none"><img src="${escapeHtml(logoUrl())}" width="190" alt="DiaspoMoney" style="display:block;width:190px;height:auto;border:0"></a>
        </td></tr>
        <tr><td align="center" style="padding:20px 24px 24px">
          <h1 style="margin:0;font-family:${FONT_TITLE};font-size:24px;line-height:1.3;font-weight:700;color:${EMAIL_COLORS.text}">${escapeHtml(title)}</h1>
          ${subtitle ? `<p style="margin:8px 0 0;font-size:15px;line-height:1.5;color:${EMAIL_COLORS.muted}">${escapeHtml(subtitle)}</p>` : ''}
        </td></tr>
        <tr><td style="padding:0 24px 16px">
      ${blocks.filter(Boolean).join('\n      ')}
        </td></tr>
        <tr><td align="center" style="padding:24px;border-top:1px solid ${EMAIL_COLORS.border};border-radius:0 0 12px 12px;background-color:${EMAIL_COLORS.page};font-size:13px;line-height:1.7;color:${EMAIL_COLORS.muted}">
          <p style="margin:0 0 12px">${TAGLINE}</p>
          <p style="margin:0 0 12px">${[
            footerLink(`${site}/services/health`, 'Santé'),
            footerLink(`${site}/services/edu`, 'Éducation'),
            footerLink(`${site}/services/immo`, 'Immobilier'),
            footerLink(`${site}/support`, 'Aide et contact'),
          ].join(separator)}</p>
          <p style="margin:0 0 12px">${footerLink(`mailto:${LEGAL_ENTITY.email}`, LEGAL_ENTITY.email)}<br>${ADDRESS}</p>
          <p style="margin:0;font-size:12px">© ${new Date().getFullYear()} ${LEGAL_ENTITY.brand}. Tous droits réservés.<br>${[
            footerLink(`${site}/legal-notice`, 'Mentions légales'),
            footerLink(`${site}/privacy-policy`, 'Politique de confidentialité'),
          ].join(separator)}</p>
        </td></tr>
      </table>
    </td>
  </tr></table>
</body>
</html>`;
}

/** Version texte : corps suivi de la même signature que la version HTML. */
export function renderEmailText(body: string): string {
  return `${body.trim().replace(/\n{3,}/g, '\n\n')}

--
${LEGAL_ENTITY.brand}
${TAGLINE}
${LEGAL_ENTITY.email}
${ADDRESS}

© ${new Date().getFullYear()} ${LEGAL_ENTITY.brand}. Tous droits réservés.`;
}

// ---- Formats ----

export const formatEmailAmount = (amount: string | number): string =>
  typeof amount === 'number' ? amount.toFixed(2) : amount;

/** Date du jour en toutes lettres. */
export function formatEmailDate(options: { time?: boolean } = {}): string {
  return new Date().toLocaleDateString('fr-FR', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    ...(options.time ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}
