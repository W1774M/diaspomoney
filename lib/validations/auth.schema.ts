/**
 * Schémas de validation Zod pour l'authentification
 * Utilisés dans les routes API pour valider les entrées
 */

import { z } from 'zod';

/**
 * Schéma pour l'inscription
 */
export const RegisterSchema = z
  .object({
    email: z.string().email('Invalid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters').optional(),
    firstName: z.string().min(1, 'First name is required').max(50),
    lastName: z.string().min(1, 'Last name is required').max(50),
    phone: z.string().max(20, 'Phone number is too long').optional(),
    countryOfResidence: z.string().max(100).optional(),
    // Nom interne transmis par la route d'inscription au service (countryOfResidence normalisé)
    country: z.string().max(100).optional(),
    targetCountry: z.string().max(100).optional(),
    targetCity: z.string().max(100).optional(),
    dateOfBirth: z
      .union([
        z.string().datetime(),
        z.string().date(),
        z.date(),
        z.string().optional(),
      ])
      .optional(),
    monthlyBudget: z.union([z.string(), z.number()]).optional(),
    securityQuestion: z.string().optional(),
    securityAnswer: z.string().optional(),
    termsAccepted: z.boolean().refine((val) => val === true, {
      message: 'You must accept the terms and conditions',
    }),
    marketingConsent: z.boolean().optional().default(false),
    selectedServices: z.array(z.string()).optional(),
    oauth: z
      .object({
        provider: z.string(),
        providerAccountId: z.string(),
        accessToken: z.string().optional(),
        refreshToken: z.string().optional(),
      })
      .optional(),
  })

/**
 * Schéma pour la réinitialisation de mot de passe
 */
export const ResetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

/**
 * Schéma pour la demande de réinitialisation de mot de passe
 */
export const ForgotPasswordSchema = z.object({
  email: z.string().email('Invalid email address'),
});

/**
 * Schéma pour compléter le profil
 */
export const CompleteProfileSchema = z.object({
  phone: z.string().max(20, 'Phone number is too long').optional(),
  countryOfResidence: z.string().max(100).optional(),
  targetCountry: z.string().max(100).optional(),
  targetCity: z.string().max(100).optional(),
  monthlyBudget: z.string().optional(),
});

/**
 * Schéma pour la connexion
 */
export const LoginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

const strongPassword = z
  .string()
  .min(8, 'Le mot de passe doit contenir au moins 8 caractères')
  .max(128, 'Le mot de passe est trop long')
  .regex(/[A-Z]/, 'Le mot de passe doit contenir une majuscule')
  .regex(/[a-z]/, 'Le mot de passe doit contenir une minuscule')
  .regex(/\d/, 'Le mot de passe doit contenir un chiffre')
  .regex(
    /[!@#$%^&*(),.?":{}|<>]/,
    'Le mot de passe doit contenir un caractère spécial',
  );

/**
 * Schéma pour la mise à jour sécurité (mot de passe et/ou 2FA) depuis Paramètres
 */
export const UpdateSecuritySchema = z
  .object({
    currentPassword: z.string().default(''),
    newPassword: z.string().default(''),
    confirmPassword: z.string().default(''),
    twoFactorEnabled: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    const changingPassword = Boolean(
      data.newPassword || data.confirmPassword || data.currentPassword,
    );
    if (!changingPassword) return;

    if (!data.currentPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Le mot de passe actuel est requis',
        path: ['currentPassword'],
      });
    }

    const passwordResult = strongPassword.safeParse(data.newPassword);
    if (!passwordResult.success) {
      for (const issue of passwordResult.error.issues) {
        ctx.addIssue({ ...issue, path: ['newPassword'] });
      }
    }

    if (data.newPassword !== data.confirmPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Les mots de passe ne correspondent pas',
        path: ['confirmPassword'],
      });
    }
  });

/**
 * Types TypeScript dérivés des schémas
 */
export type RegisterInput = z.infer<typeof RegisterSchema>;
export type ResetPasswordInput = z.infer<typeof ResetPasswordSchema>;
export type ForgotPasswordInput = z.infer<typeof ForgotPasswordSchema>;
export type CompleteProfileInput = z.infer<typeof CompleteProfileSchema>;
export type LoginInput = z.infer<typeof LoginSchema>;
export type UpdateSecurityInput = z.infer<typeof UpdateSecuritySchema>;

