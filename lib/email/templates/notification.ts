/**
 * Habillage des notifications in-app envoyées aussi par e-mail.
 *
 * Leur contenu est un texte brut (services/notification) : il est mis en forme ici sans changer
 * les gabarits, partagés avec l'in-app et le SMS :
 * - « - Libellé: valeur » → ligne de tableau ;
 * - « Libellé : https://… » en fin de ligne → bouton, seulement vers DiaspoMoney : une partie du
 *   texte peut venir d'un utilisateur, qui ne doit pas pouvoir créer un bouton vers son site ;
 * - le reste → paragraphes, entièrement échappés.
 */

import { LEGAL_ENTITY } from '@/lib/legal/company';
import { button, details, emailAppUrl, escapeHtml, paragraph, renderEmailLayout, type EmailDetail } from './layout';

const DETAIL = /^[-•]\s*([^:]{1,40}):(?!\/\/)\s*(.*)$/;
/** [texte qui précède, libellé de l'action, adresse] */
const ACTION = /^(?:(.*[.!?;])\s+)?(?:👉\s*)?([^.!?:;]{1,80}):\s*(https?:\/\/\S+)$/u;

/** Libellés trop courts pour un bouton compréhensible hors contexte. */
const ACTION_LABELS: Record<string, string> = {
  détails: 'Voir les détails',
  'votre historique': 'Voir mon historique',
  fiche: 'Voir la fiche',
};

function isOwnUrl(url: string): boolean {
  try {
    const { origin } = new URL(url);
    return [emailAppUrl(), LEGAL_ENTITY.website].some(base => new URL(base).origin === origin);
  } catch {
    return false;
  }
}

function actionLabel(raw: string): string {
  const label = raw.trim();
  return ACTION_LABELS[label.toLowerCase()] ?? label.charAt(0).toUpperCase() + label.slice(1);
}

export function notificationHtml(subject: string, content: string): string {
  const blocks: string[] = [];
  let lines: string[] = [];
  let rows: EmailDetail[] = [];

  const flush = () => {
    if (lines.length > 0) blocks.push(paragraph(lines.map(escapeHtml).join('<br>')));
    if (rows.length > 0) blocks.push(details(rows));
    lines = [];
    rows = [];
  };

  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim();
    const [, detailLabel, detailValue] = DETAIL.exec(line) ?? [];
    const [, before, label, url] = ACTION.exec(line) ?? [];

    if (!line) {
      flush();
    } else if (detailLabel) {
      if (lines.length > 0) flush();
      rows.push({ label: detailLabel.trim(), value: detailValue || '—' });
    } else {
      if (rows.length > 0) flush();
      if (label && url && isOwnUrl(url)) {
        if (before) lines.push(before.replace(/\s*;$/, '.'));
        flush();
        blocks.push(button(url, actionLabel(label)));
      } else {
        lines.push(line);
      }
    }
  }
  flush();

  return renderEmailLayout({
    title: subject,
    preheader: content.replace(/\s+/g, ' ').trim().slice(0, 140),
    blocks,
  });
}
