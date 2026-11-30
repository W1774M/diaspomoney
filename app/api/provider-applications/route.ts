/**
 * Candidature prestataire du compte connecté.
 * GET : la candidature déjà envoyée, s'il y en a une.
 * POST : pièces justificatives (PDF, JPEG, PNG ou WebP, 5 Mo) et envoi.
 */
import { handleApiRoute } from '@/lib/api/error-handler';
import { requireApiSession } from '@/lib/api/auth';
import { getMongoClient } from '@/lib/mongodb';
import {
  PROVIDER_APPLICATIONS_COLLECTION,
  PROVIDER_APPLICATION_DOCUMENTS,
  PROVIDER_APPLICATION_DOCUMENT_KINDS,
  PROVIDER_APPLICATION_FILES_COLLECTION,
  PROVIDER_APPLICATION_FILE_MAX_BYTES,
  providerApplicationDocumentLabel,
  sniffApplicationDocument,
  toProviderApplication,
  type ProviderApplicationDocument,
  type ProviderApplicationDocumentKind,
} from '@/lib/provider-applications';
import { Binary } from 'mongodb';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

function safeFileName(name: string): string {
  const cleaned = name.replace(/[^\w.\- ()àâäéèêëïîôùûüçÀÂÄÉÈÊËÏÎÔÙÛÜÇ]/g, '').trim();
  return cleaned.slice(0, 120) || 'document';
}

export async function GET(request: NextRequest) {
  return handleApiRoute(request, async () => {
    const session = await requireApiSession();
    const email = session.user.email?.toLowerCase();
    const client = await getMongoClient();
    const doc = await client
      .db()
      .collection(PROVIDER_APPLICATIONS_COLLECTION)
      .find({
        $or: [{ userId: session.user.id }, ...(email ? [{ email }] : [])],
      })
      .sort({ submittedAt: -1 })
      .limit(1)
      .next();

    return NextResponse.json(
      { success: true, application: doc ? toProviderApplication(doc) : null },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }, 'api/provider-applications');
}

export async function POST(request: NextRequest) {
  return handleApiRoute(request, async () => {
    const session = await requireApiSession();
    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return NextResponse.json({ error: 'Format de requête invalide' }, { status: 400 });
    }

    const incoming: {
      kind: ProviderApplicationDocumentKind;
      bytes: Uint8Array;
      contentType: string;
      fileName: string;
    }[] = [];

    for (const kind of PROVIDER_APPLICATION_DOCUMENT_KINDS) {
      const entry = formData.get(kind);
      if (!(entry instanceof File) || entry.size === 0) continue;
      const label = providerApplicationDocumentLabel(kind);
      if (entry.size > PROVIDER_APPLICATION_FILE_MAX_BYTES) {
        return NextResponse.json(
          { error: `${label} : fichier trop lourd (5 Mo maximum)` },
          { status: 400 },
        );
      }
      const bytes = new Uint8Array(await entry.arrayBuffer());
      const contentType = sniffApplicationDocument(bytes);
      if (!contentType) {
        return NextResponse.json(
          { error: `${label} : format non pris en charge (PDF, JPEG, PNG ou WebP)` },
          { status: 400 },
        );
      }
      incoming.push({ kind, bytes, contentType, fileName: safeFileName(entry.name) });
    }

    if (!incoming.some((file) => file.kind === 'identity')) {
      return NextResponse.json(
        { error: "Ajoutez votre pièce d'identité pour soumettre la candidature" },
        { status: 400 },
      );
    }

    const client = await getMongoClient();
    const db = client.db();
    const files = db.collection(PROVIDER_APPLICATION_FILES_COLLECTION);
    const applications = db.collection(PROVIDER_APPLICATIONS_COLLECTION);
    const now = new Date();

    const documents: ProviderApplicationDocument[] = [];
    for (const file of incoming) {
      const inserted = await files.insertOne({
        data: new Binary(file.bytes),
        contentType: file.contentType,
        fileName: file.fileName,
        kind: file.kind,
        ownerId: session.user.id,
        createdAt: now,
      });
      documents.push({
        kind: file.kind,
        fileId: inserted.insertedId.toString(),
        fileName: file.fileName,
        contentType: file.contentType,
      });
    }

    const email = session.user.email?.toLowerCase() || '';
    const existing = await applications
      .find({ $or: [{ userId: session.user.id }, ...(email ? [{ email }] : [])] })
      .sort({ submittedAt: -1 })
      .limit(1)
      .next();

    if (existing) {
      await applications.updateOne(
        { _id: existing['_id'] },
        {
          $set: {
            documents,
            documentsSubmittedAt: now,
            updatedAt: now,
            userId: session.user.id,
            status: existing['status'] ?? 'new',
          },
        },
      );
    } else {
      await applications.insertOne({
        name: session.user.name || '',
        email,
        phone: '',
        status: 'new',
        source: 'roadmap',
        documents,
        documentsSubmittedAt: now,
        submittedAt: now,
        createdAt: now,
        updatedAt: now,
        userId: session.user.id,
      });
    }

    return NextResponse.json(
      {
        success: true,
        documents: documents.map((document) => ({
          ...document,
          label:
            PROVIDER_APPLICATION_DOCUMENTS.find((item) => item.kind === document.kind)?.label ??
            document.fileName,
        })),
      },
      { status: 201 },
    );
  }, 'api/provider-applications');
}
