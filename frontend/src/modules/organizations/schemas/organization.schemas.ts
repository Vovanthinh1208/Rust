import * as z from 'zod';
import { uuidSchema } from '@/shared/validators/password';

/** Trimmed name: 1 to 100 Unicode characters (organizations domain rule). */
export const organizationNameSchema = z
  .string()
  .trim()
  .refine((value) => Array.from(value).length >= 1, { message: 'Enter a name.' })
  .refine((value) => Array.from(value).length <= 100, { message: 'Use at most 100 characters.' });

export const organizationFormSchema = z.object({ name: organizationNameSchema });
export type OrganizationFormValues = z.infer<typeof organizationFormSchema>;

export const memberFormSchema = z.object({ accountId: uuidSchema });
export type MemberFormValues = z.infer<typeof memberFormSchema>;
