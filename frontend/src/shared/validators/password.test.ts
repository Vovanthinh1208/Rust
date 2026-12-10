import { describe, expect, it } from 'vitest';
import { newPasswordSchema } from './password';

describe('newPasswordSchema', () => {
  it('accepts 15 Unicode characters', () => {
    expect(newPasswordSchema.safeParse('correct horse b').success).toBe(true);
    expect(newPasswordSchema.safeParse('ééééééééééééééé').success).toBe(true);
  });

  it('rejects fewer than 15 characters', () => {
    expect(newPasswordSchema.safeParse('short password').success).toBe(false);
  });

  it('rejects more than 1024 UTF-8 bytes', () => {
    expect(newPasswordSchema.safeParse('é'.repeat(513)).success).toBe(false);
  });
});
