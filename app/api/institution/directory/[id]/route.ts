import { ObjectId } from 'mongodb';
import { NextRequest } from 'next/server';

import { auth } from '@/auth';
import { ApiError, ApiErrors, handleApiRoute } from '@/lib/api/error-handler';
import { ROLES } from '@/lib/constants';
import { getDatabase } from '@/lib/mongodb';

const COLLECTION = 'institution_directory';

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } },
) {
  return handleApiRoute(request, async () => {
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) throw ApiErrors.UNAUTHORIZED;

    const { id } = await Promise.resolve(params);
    if (!ObjectId.isValid(id)) {
      throw new ApiError(400, 'Identifiant invalide', 'INVALID_ID');
    }

    let objectId: ObjectId;
    try {
      objectId = new ObjectId(userId);
    } catch {
      throw ApiErrors.FORBIDDEN;
    }

    const db = await getDatabase();
    const user = await db.collection('users').findOne({ _id: objectId });
    const roles = Array.isArray(user?.['roles']) ? (user['roles'] as string[]) : [];
    const providerInfo = user?.['providerInfo'] as { type?: string } | undefined;
    if (!roles.includes(ROLES.PROVIDER) || providerInfo?.type !== 'INSTITUTION') {
      throw ApiErrors.FORBIDDEN;
    }

    const result = await db.collection(COLLECTION).deleteOne({
      _id: new ObjectId(id),
      institutionId: userId,
    });
    if (result.deletedCount !== 1) throw ApiErrors.NOT_FOUND;
    return { deleted: true };
  }, 'api/institution/directory/[id]');
}
