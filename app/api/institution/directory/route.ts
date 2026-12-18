import { ObjectId } from 'mongodb';
import { NextRequest } from 'next/server';

import { auth } from '@/auth';
import { ApiError, ApiErrors, handleApiRoute } from '@/lib/api/error-handler';
import { ROLES } from '@/lib/constants';
import {
  canManageSection,
  parseDirectoryName,
  parseDirectoryNote,
} from '@/lib/institution/directory';
import { getInstitutionSection } from '@/lib/institution/sections';
import { getDatabase } from '@/lib/mongodb';

const COLLECTION = 'institution_directory';

interface DirectoryDoc {
  _id: ObjectId;
  institutionId: string;
  section: string;
  name: string;
  note?: string;
  createdAt: Date;
}

function toEntry(doc: DirectoryDoc) {
  return {
    id: doc._id.toString(),
    name: doc.name,
    ...(doc.note ? { note: doc.note } : {}),
    createdAt: doc.createdAt.toISOString(),
  };
}

async function requireInstitution(section: string) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) throw ApiErrors.UNAUTHORIZED;

  let objectId: ObjectId;
  try {
    objectId = new ObjectId(userId);
  } catch {
    throw ApiErrors.FORBIDDEN;
  }

  const db = await getDatabase();
  const user = await db.collection('users').findOne({ _id: objectId });
  const roles = Array.isArray(user?.['roles']) ? (user['roles'] as string[]) : [];
  if (!roles.includes(ROLES.PROVIDER)) throw ApiErrors.FORBIDDEN;

  const providerInfo = user?.['providerInfo'] as { type?: string; category?: string } | undefined;
  if (providerInfo?.type !== 'INSTITUTION') throw ApiErrors.FORBIDDEN;

  if (!getInstitutionSection(section)) {
    throw new ApiError(400, 'Liste inconnue', 'UNKNOWN_SECTION');
  }
  if (!canManageSection(providerInfo.category, section)) {
    throw new ApiError(403, 'Cette liste ne fait pas partie de votre établissement', 'SECTION_FORBIDDEN');
  }

  return { db, institutionId: userId };
}

export async function GET(request: NextRequest) {
  return handleApiRoute(request, async () => {
    const section = new URL(request.url).searchParams.get('section') ?? '';
    const { db, institutionId } = await requireInstitution(section);
    const docs = await db
      .collection<DirectoryDoc>(COLLECTION)
      .find({ institutionId, section })
      .sort({ createdAt: 1, _id: 1 })
      .toArray();
    return { entries: docs.map(toEntry) };
  }, 'api/institution/directory');
}

export async function POST(request: NextRequest) {
  return handleApiRoute(request, async () => {
    const body = await request.json().catch(() => {
      throw new ApiError(400, 'Corps de requête illisible', 'INVALID_BODY');
    });
    const section = typeof body?.section === 'string' ? body.section : '';
    const { db, institutionId } = await requireInstitution(section);
    const name = parseDirectoryName(body?.name);
    if (!name) {
      throw new ApiError(400, 'Indiquez un nom', 'INVALID_NAME');
    }
    const note = parseDirectoryNote(body?.note);
    if (note === null) {
      throw new ApiError(400, 'La précision est trop longue', 'INVALID_NOTE');
    }

    const createdAt = new Date();
    const doc: Omit<DirectoryDoc, '_id'> & { _id?: ObjectId } = {
      institutionId,
      section,
      name,
      createdAt,
      ...(note ? { note } : {}),
    };
    const result = await db.collection<DirectoryDoc>(COLLECTION).insertOne(doc as DirectoryDoc);
    return {
      entry: toEntry({ ...doc, _id: result.insertedId } as DirectoryDoc),
    };
  }, 'api/institution/directory');
}
