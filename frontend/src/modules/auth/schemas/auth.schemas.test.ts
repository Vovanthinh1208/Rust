import { describe, expect, it } from 'vitest';
import { safeReturnPath } from '../utils/return-path';
import { readFragmentToken, signupSchema } from './auth.schemas';

describe('readFragmentToken', () => {
  it('reads the token from a mail-link fragment', () => {
    expect(readFragmentToken('#token=abc.def')).toBe('abc.def');
  });

  it('returns null without a token', () => {
    expect(readFragmentToken('')).toBeNull();
    expect(readFragmentToken('#token=')).toBeNull();
  });
});

describe('signupSchema', () => {
  it('requires matching passwords', () => {
    const result = signupSchema.safeParse({
      email: 'a@example.test',
      password: 'correct horse battery',
      confirmPassword: 'other horse battery',
    });
    expect(result.success).toBe(false);
  });
});

describe('safeReturnPath', () => {
  it('keeps in-app paths', () => {
    expect(safeReturnPath('/organizations/1?x=1')).toBe('/organizations/1?x=1');
  });

  it('rejects other origins', () => {
    expect(safeReturnPath('https://evil.example')).toBe('/');
    expect(safeReturnPath('//evil.example')).toBe('/');
    expect(safeReturnPath(null)).toBe('/');
  });
});
