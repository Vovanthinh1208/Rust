import * as z from 'zod';
import { emailSchema, newPasswordSchema } from '@/shared/validators/password';

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.'),
});
export type LoginValues = z.infer<typeof loginSchema>;

export const signupSchema = z
  .object({ email: emailSchema, password: newPasswordSchema, confirmPassword: z.string() })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'The passwords do not match.',
  });
export type SignupValues = z.infer<typeof signupSchema>;

export const emailOnlySchema = z.object({ email: emailSchema });
export type EmailOnlyValues = z.infer<typeof emailOnlySchema>;

export const resetPasswordSchema = z
  .object({ newPassword: newPasswordSchema, confirmPassword: z.string() })
  .refine((values) => values.newPassword === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'The passwords do not match.',
  });
export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;

export const mfaSchema = z.object({
  kind: z.enum(['totp', 'recovery_code']),
  code: z.string().trim().min(1, 'Enter the code.'),
});
export type MfaValues = z.infer<typeof mfaSchema>;

/** Reads `token` from a mail link such as `/verify-email#token=...`. The fragment never reaches a server. */
export const readFragmentToken = (hash: string) => {
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  const token = params.get('token');
  return token && token.length > 0 ? token : null;
};
