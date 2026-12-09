import * as z from 'zod';

const characters = (value: string) => Array.from(value).length;
const utf8Bytes = (value: string) => new TextEncoder().encode(value).length;

/** Limits from docs/behavior/posts-and-comments.md. The API stays the authority. */
export const POST_TITLE_MAX = 200;
export const POST_BODY_MAX = 8000;
export const POST_BODY_MAX_BYTES = 12_000;
export const COMMENT_BODY_MAX = 2000;
export const COMMENT_BODY_MAX_BYTES = 8000;

export const postFormSchema = z.object({
  title: z
    .string()
    .refine((value) => characters(value) >= 1, 'Enter a title.')
    .refine(
      (value) => characters(value) <= POST_TITLE_MAX,
      `Use at most ${POST_TITLE_MAX} characters.`,
    ),
  body: z
    .string()
    .refine((value) => characters(value) >= 1, 'Enter the post text.')
    .refine(
      (value) => characters(value) <= POST_BODY_MAX,
      `Use at most ${POST_BODY_MAX} characters.`,
    )
    .refine((value) => utf8Bytes(value) <= POST_BODY_MAX_BYTES, 'The text is too long.'),
  state: z.enum(['draft', 'published']),
  attachmentIds: z.array(z.uuid()).max(10, 'Attach at most ten files.'),
});
export type PostFormValues = z.infer<typeof postFormSchema>;

export const commentFormSchema = z.object({
  body: z
    .string()
    .refine((value) => value.trim().length >= 1, 'Write a comment.')
    .refine(
      (value) => characters(value) <= COMMENT_BODY_MAX,
      `Use at most ${COMMENT_BODY_MAX} characters.`,
    )
    .refine((value) => utf8Bytes(value) <= COMMENT_BODY_MAX_BYTES, 'The comment is too long.'),
});
export type CommentFormValues = z.infer<typeof commentFormSchema>;
