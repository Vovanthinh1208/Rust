import * as z from 'zod';
import { newPasswordSchema } from '@/shared/validators/password';

export const profileFormSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Enter a display name.')
    .max(80, 'Use at most 80 characters.'),
  bio: z.string().max(1000, 'Use at most 1000 characters.'),
});
export type ProfileFormValues = z.infer<typeof profileFormSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password.'),
    newPassword: newPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'The passwords do not match.',
  });
export type ChangePasswordValues = z.infer<typeof changePasswordSchema>;

export const initialPasswordSchema = z
  .object({ newPassword: newPasswordSchema, confirmPassword: z.string() })
  .refine((values) => values.newPassword === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'The passwords do not match.',
  });
export type InitialPasswordValues = z.infer<typeof initialPasswordSchema>;

export const totpCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6,8}$/u, 'Enter the code from your authenticator app.'),
});
export type TotpCodeValues = z.infer<typeof totpCodeSchema>;

export const mfaProofSchema = z.object({
  kind: z.enum(['totp', 'recovery_code']),
  code: z.string().trim().min(1, 'Enter the code.'),
});
export type MfaProofValues = z.infer<typeof mfaProofSchema>;
