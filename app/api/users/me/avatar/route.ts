import { auth } from '@/auth';
import { getMongoClient } from '@/lib/mongodb';
import { existsSync } from 'fs';
import { unlink } from 'fs/promises';
import { Binary, ObjectId, type Db } from 'mongodb';
import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { invalidateAppCache } from '@/lib/cache/redis';
import {
  USER_AVATARS_COLLECTION,
  avatarApiId,
  diskAvatarPath,
  userAvatarUrl,
} from '@/lib/user-avatars';

// Configuration pour désactiver le body parsing automatique de Next.js
// et permettre le parsing manuel du FormData
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Retire l'ancienne photo : document en base, ou fichier encore sur le disque. */
async function removeStoredAvatar(db: Db, avatar: unknown): Promise<void> {
  if (typeof avatar !== 'string' || !avatar) return;
  const id = avatarApiId(avatar);
  if (id) {
    await db.collection(USER_AVATARS_COLLECTION).deleteOne({ _id: new ObjectId(id) });
    return;
  }
  const filePath = diskAvatarPath(avatar);
  if (!filePath || !existsSync(filePath)) return;
  try {
    await unlink(filePath);
  } catch (error) {
    logger.warn({
      msg: "Impossible de supprimer l'ancien avatar",
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * POST /api/users/me/avatar - Upload une photo de profil
 */
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.email || !session.user.id) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }

    // Vérifier le Content-Type
    const contentType = request.headers.get('content-type');
    if (!contentType || !contentType.includes('multipart/form-data')) {
      // Next.js peut ne pas inclure le Content-Type dans les headers
      // mais on peut quand même essayer de parser le FormData
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error(
        `Erreur de parsing FormData: ${errorMessage}`
      );
      return NextResponse.json(
        { 
          error: 'Format de requête invalide. Veuillez utiliser FormData.',
          details: process.env.NODE_ENV === 'development' ? errorMessage : undefined,
        },
        { status: 400 },
      );
    }

    const file = formData.get('avatar') as File | null;

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: 'Aucun fichier fourni ou format invalide' },
        { status: 400 },
      );
    }

    // Vérifier le type de fichier
    if (!file.type || !file.type.startsWith('image/')) {
      return NextResponse.json(
        { error: 'Le fichier doit être une image' },
        { status: 400 },
      );
    }

    // Vérifier la taille (max 5MB)
    const maxSize = 5 * 1024 * 1024; // 5MB
    if (file.size > maxSize) {
      return NextResponse.json(
        { error: 'Le fichier est trop volumineux (max 5MB)' },
        { status: 400 },
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const userId = session.user.id;
    const client = await getMongoClient();
    const db = client.db();
    const inserted = await db.collection(USER_AVATARS_COLLECTION).insertOne({
      data: new Binary(bytes),
      contentType: file.type,
      size: bytes.byteLength,
      userId: session.user.id,
      createdAt: new Date(),
    });
    const avatarUrl = userAvatarUrl(inserted.insertedId.toString());

    const users = db.collection('users');
    const currentUser = await users.findOne({ _id: new ObjectId(userId) });
    await removeStoredAvatar(db, (currentUser as { avatar?: unknown })?.avatar);

    await users.updateOne(
      { _id: new ObjectId(userId) },
      {
        $set: {
          avatar: avatarUrl,
          updatedAt: new Date(),
        },
      },
    );
    await invalidateAppCache('UserRepository'); // écriture hors dépôt : vider le cache

    return NextResponse.json({
      success: true,
      avatar: avatarUrl,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : undefined;
    logger.error({
      msg: `Erreur lors de l'upload de la photo de profil: ${errorMessage}`,
      type: 'error',
      error: errorMessage,
      stack: errorStack,
    });
    return NextResponse.json(
      { 
        error: "Erreur lors de l'upload de la photo de profil",
        details: process.env.NODE_ENV === 'development' ? errorMessage : undefined,
      },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/users/me/avatar - Supprime la photo de profil
 */
export async function DELETE() {
  try {
    const session = await auth();
    if (!session?.user?.email || !session.user.id) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }

    const userId = session.user.id;

    const client = await getMongoClient();
    const db = client.db();
    const users = db.collection('users');

    const currentUser = await users.findOne({ _id: new ObjectId(userId) });
    await removeStoredAvatar(db, (currentUser as { avatar?: unknown })?.avatar);

    await users.updateOne(
      { _id: new ObjectId(userId) },
      {
        $set: {
          avatar: null,
          updatedAt: new Date(),
        },
      },
    );
    await invalidateAppCache('UserRepository'); // écriture hors dépôt : vider le cache

    return NextResponse.json({
      success: true,
      message: 'Photo de profil supprimée',
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : undefined;
    logger.error({
      msg: `Erreur lors de la suppression de la photo de profil: ${errorMessage}`,
      type: 'error',
      error: errorMessage,
      stack: errorStack,
    });
    return NextResponse.json(
      { error: 'Erreur lors de la suppression de la photo de profil' },
      { status: 500 },
    );
  }
}
