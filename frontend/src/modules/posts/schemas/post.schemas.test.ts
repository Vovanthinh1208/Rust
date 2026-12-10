import { describe, expect, it } from 'vitest';
import { commentFormSchema, postFormSchema } from './post.schemas';

const valid = { title: 'Hello', body: 'Text', state: 'published' as const, attachmentIds: [] };

describe('postFormSchema', () => {
  it('accepts a valid post', () => {
    expect(postFormSchema.safeParse(valid).success).toBe(true);
  });

  it('enforces title and body limits', () => {
    expect(postFormSchema.safeParse({ ...valid, title: '' }).success).toBe(false);
    expect(postFormSchema.safeParse({ ...valid, title: 'x'.repeat(201) }).success).toBe(false);
    expect(postFormSchema.safeParse({ ...valid, body: 'x'.repeat(8001) }).success).toBe(false);
    // 4,000 four-byte characters exceed the 12,000-byte limit.
    expect(postFormSchema.safeParse({ ...valid, body: '😀'.repeat(4000) }).success).toBe(false);
  });

  it('allows at most ten attachments', () => {
    const ids = Array.from(
      { length: 11 },
      (_, index) => `0190a1b2-c3d4-7e5f-8a6b-${String(index).padStart(12, '0')}`,
    );
    expect(postFormSchema.safeParse({ ...valid, attachmentIds: ids }).success).toBe(false);
  });
});

describe('commentFormSchema', () => {
  it('rejects blank comments', () => {
    expect(commentFormSchema.safeParse({ body: '   ' }).success).toBe(false);
  });
});
