import { auth } from '@/auth';
import {
  ApiError,
  ApiErrors,
  handleApiRoute,
  validateBody,
} from '@/lib/api/error-handler';
import { UpdateSecuritySchema } from '@/lib/validations/auth.schema';
import { getUserRepository } from '@/repositories';
import bcrypt from 'bcryptjs';
import { NextRequest } from 'next/server';

/**
 * PUT /api/users/me/security — changer le mot de passe et/ou la 2FA
 */
export async function PUT(request: NextRequest) {
  return handleApiRoute(
    request,
    async () => {
      const session = await auth();
      if (!session?.user?.email) {
        throw ApiErrors.UNAUTHORIZED;
      }

      const body = await request.json();
      const data = validateBody(body, UpdateSecuritySchema);

      const userRepository = getUserRepository();
      const user = await userRepository.findByEmail(session.user.email);
      if (!user?.id) {
        throw ApiErrors.NOT_FOUND;
      }

      const changingPassword = Boolean(data.newPassword);
      const twoFA = await userRepository.get2FAInfo(user.id);
      const currentlyEnabled = twoFA?.twoFactorEnabled === true;
      const wantsTwoFactor = data.twoFactorEnabled === true;
      const changingTwoFactor =
        data.twoFactorEnabled !== undefined && wantsTwoFactor !== currentlyEnabled;

      if (!changingPassword && !changingTwoFactor) {
        throw new ApiError(
          400,
          'Aucune modification de sécurité à enregistrer',
          'NO_SECURITY_CHANGES',
        );
      }

      if (changingPassword) {
        const ok = await userRepository.verifyPassword(
          user.id,
          data.currentPassword,
        );
        if (!ok) {
          throw new ApiError(
            400,
            'Mot de passe actuel incorrect',
            'INVALID_CURRENT_PASSWORD',
          );
        }

        const hashedPassword = await bcrypt.hash(data.newPassword, 12);
        const updated = await userRepository.updatePassword(
          user.id,
          hashedPassword,
        );
        if (!updated) {
          throw ApiErrors.INTERNAL_ERROR;
        }
      }

      if (changingTwoFactor) {
        if (wantsTwoFactor) {
          if (!twoFA?.twoFactorSecret) {
            throw new ApiError(
              400,
              "L'activation de la double authentification nécessite une configuration préalable (secret TOTP). Elle n'est pas disponible depuis ce formulaire.",
              'TWO_FACTOR_SETUP_REQUIRED',
            );
          }
          const enabled = await userRepository.enable2FA(user.id);
          if (!enabled) {
            throw ApiErrors.INTERNAL_ERROR;
          }
        } else {
          const disabled = await userRepository.disable2FA(user.id);
          if (!disabled) {
            throw ApiErrors.INTERNAL_ERROR;
          }
        }
      }

      return {
        success: true,
        message: 'Paramètres de sécurité mis à jour avec succès',
        passwordChanged: changingPassword,
        twoFactorChanged: changingTwoFactor,
      };
    },
    'api/users/me/security',
  );
}
