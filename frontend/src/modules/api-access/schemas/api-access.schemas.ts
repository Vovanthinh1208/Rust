import * as z from 'zod';

export const apiClientFormSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name.').max(100, 'Use at most 100 characters.'),
  scopes: z.array(z.enum(['organizations:read', 'posts:read'])),
});
export type ApiClientFormValues = z.infer<typeof apiClientFormSchema>;

export const issueKeyFormSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name.').max(100, 'Use at most 100 characters.'),
  expiresInDays: z.coerce
    .number<string>()
    .int('Use whole days.')
    .min(1, 'Use at least 1 day.')
    .max(365, 'Use at most 365 days.'),
});
export type IssueKeyFormInput = z.input<typeof issueKeyFormSchema>;
export type IssueKeyFormValues = z.output<typeof issueKeyFormSchema>;
