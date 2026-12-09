import { describe, expect, it } from 'vitest';
import { totpSecretFromUrl } from './totp';

describe('totpSecretFromUrl', () => {
  it('reads the secret parameter', () => {
    expect(totpSecretFromUrl('otpauth://totp/Kit:a%40b?secret=JBSWY3DP&issuer=Kit')).toBe(
      'JBSWY3DP',
    );
  });

  it('returns null for an invalid URL', () => {
    expect(totpSecretFromUrl('not a url')).toBeNull();
  });
});
