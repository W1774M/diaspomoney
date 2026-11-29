/**
 * Candidatures « Devenir prestataire » (formulaire de la roadmap, page d'accueil).
 * Stockées dans la collection Mongo `roadmap_provider_interest`.
 * Module partagé client/serveur : types, libellés et schémas de validation.
 */
import { z } from 'zod';

export const PROVIDER_APPLICATIONS_COLLECTION = 'roadmap_provider_interest';

export const PROVIDER_APPLICATION_STATUSES = ['new', 'contacted', 'accepted', 'rejected'] as const;
export type ProviderApplicationStatus = (typeof PROVIDER_APPLICATION_STATUSES)[number];

export const PROVIDER_APPLICATION_STATUS_LABELS: Record<ProviderApplicationStatus, string> = {
  new: 'Nouvelle',
  contacted: 'Contactée',
  accepted: 'Acceptée',
  rejected: 'Refusée',
};

/** Pièces demandées sur la page de candidature. Seule l'identité est obligatoire. */
export const PROVIDER_APPLICATION_DOCUMENTS = [
  { kind: 'identity', label: "Pièce d'identité", required: true },
  { kind: 'address', label: 'Justificatif de domicile', required: false },
  { kind: 'skills', label: 'Certificats de compétences', required: false },
  { kind: 'insurance', label: 'Assurance responsabilité civile', required: false },
] as const;

export type ProviderApplicationDocumentKind = (typeof PROVIDER_APPLICATION_DOCUMENTS)[number]['kind'];

export const PROVIDER_APPLICATION_DOCUMENT_KINDS = PROVIDER_APPLICATION_DOCUMENTS.map(
  (document) => document.kind,
);

export const PROVIDER_APPLICATION_FILES_COLLECTION = 'provider_application_files';

export const PROVIDER_APPLICATION_FILE_MAX_BYTES = 5 * 1024 * 1024;

const DOCUMENT_LABELS: Record<ProviderApplicationDocumentKind, string> = {
  identity: "Pièce d'identité",
  address: 'Justificatif de domicile',
  skills: 'Certificats de compétences',
  insurance: 'Assurance responsabilité civile',
};

export function providerApplicationDocumentLabel(kind: string): string {
  return kind in DOCUMENT_LABELS
    ? DOCUMENT_LABELS[kind as ProviderApplicationDocumentKind]
    : 'Pièce jointe';
}

/** PDF, JPEG, PNG ou WebP, d'après la signature du fichier. */
export function sniffApplicationDocument(bytes: Uint8Array): string | null {
  const startsWith = (...sig: number[]) =>
    bytes.length >= sig.length && sig.every((b, i) => bytes[i] === b);
  if (startsWith(0x25, 0x50, 0x44, 0x46)) return 'application/pdf';
  if (startsWith(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (startsWith(0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (
    bytes.length >= 12 &&
    startsWith(0x52, 0x49, 0x46, 0x46) &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export interface ProviderApplicationDocument {
  kind: ProviderApplicationDocumentKind;
  fileId: string;
  fileName: string;
  contentType: string;
}

export interface ProviderApplication {
  id: string;
  name: string;
  email: string;
  phone: string;
  status: ProviderApplicationStatus;
  note: string;
  documents: ProviderApplicationDocument[];
  submittedAt: string | null;
  updatedAt: string | null;
  /**
   * Origine : formulaire « Devenir prestataire » (roadmap, par défaut) ou
   * prestataire sans compte ajouté par un CSM à son portefeuille
   * (services/csm/propose-provider.use-case.ts).
   */
  source: 'roadmap' | 'csm';
  /** Nom du CSM qui a proposé le prestataire. */
  proposedBy?: string;
  /** Compte prestataire (en attente) créé pour cette proposition. */
  providerUserId?: string;
}

export const ProviderApplicationUpdateSchema = z
  .object({
    status: z.enum(PROVIDER_APPLICATION_STATUSES).optional(),
    note: z.string().trim().max(2000).optional(),
  })
  .refine((data) => data.status !== undefined || data.note !== undefined, {
    message: 'Rien à modifier',
  });

export type ProviderApplicationUpdate = z.infer<typeof ProviderApplicationUpdateSchema>;

/** Les documents antérieurs à la gestion du statut n'en ont pas : ils sont « nouveaux ». */
export function normalizeApplicationStatus(value: unknown): ProviderApplicationStatus {
  return PROVIDER_APPLICATION_STATUSES.includes(value as ProviderApplicationStatus)
    ? (value as ProviderApplicationStatus)
    : 'new';
}

function toIso(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function toDocuments(value: unknown): ProviderApplicationDocument[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const doc = item as Record<string, unknown>;
    const kind = doc['kind'];
    if (!PROVIDER_APPLICATION_DOCUMENT_KINDS.includes(kind as ProviderApplicationDocumentKind)) {
      return [];
    }
    if (typeof doc['fileId'] !== 'string' || !doc['fileId']) return [];
    return [
      {
        kind: kind as ProviderApplicationDocumentKind,
        fileId: doc['fileId'],
        fileName: typeof doc['fileName'] === 'string' ? doc['fileName'] : 'document',
        contentType: typeof doc['contentType'] === 'string' ? doc['contentType'] : 'application/octet-stream',
      },
    ];
  });
}

export function toProviderApplication(doc: Record<string, unknown>): ProviderApplication {
  return {
    id: String(doc['_id']),
    name: String(doc['name'] ?? ''),
    email: String(doc['email'] ?? ''),
    phone: String(doc['phone'] ?? ''),
    status: normalizeApplicationStatus(doc['status']),
    note: typeof doc['note'] === 'string' ? doc['note'] : '',
    documents: toDocuments(doc['documents']),
    submittedAt: toIso(doc['submittedAt'] ?? doc['createdAt']),
    updatedAt: toIso(doc['updatedAt']),
    source: doc['source'] === 'csm' ? 'csm' : 'roadmap',
    ...(typeof doc['csmName'] === 'string' && doc['csmName']
      ? { proposedBy: doc['csmName'] }
      : {}),
    ...(doc['providerUserId'] ? { providerUserId: String(doc['providerUserId']) } : {}),
  };
}
