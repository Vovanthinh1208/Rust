import * as z from 'zod';

/**
 * New-password rule of the API: at least 15 Unicode characters and at most 1024 UTF-8 bytes.
 * The API remains the authority; this check only gives faster feedback.
 */
export const NEW_PASSWORD_MIN_CHARACTERS = 15;
export const NEW_PASSWORD_MAX_BYTES = 1024;

export const newPasswordSchema = z
  .string()
  .refine((value) => Array.from(value).length >= NEW_PASSWORD_MIN_CHARACTERS, {
    message: `Use at least ${NEW_PASSWORD_MIN_CHARACTERS} characters.`,
  })
  .refine((value) => new TextEncoder().encode(value).length <= NEW_PASSWORD_MAX_BYTES, {
    message: 'The password is too long.',
  });

export const emailSchema = z.email('Enter a valid email address.');

export const uuidSchema = z.uuid('Enter a valid ID (UUID).');
