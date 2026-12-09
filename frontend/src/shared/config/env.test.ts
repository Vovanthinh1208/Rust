import { describe, expect, it } from 'vitest';
import { parseApiBaseUrl } from './env';

describe('parseApiBaseUrl', () => {
  it('uses the same origin when empty', () => {
    expect(parseApiBaseUrl(undefined)).toBe('');
    expect(parseApiBaseUrl('  ')).toBe('');
  });

  it('accepts an origin and drops a trailing slash', () => {
    expect(parseApiBaseUrl('https://api.example.com/')).toBe('https://api.example.com');
  });

  it('rejects paths and other protocols', () => {
    expect(() => parseApiBaseUrl('https://api.example.com/api/v1')).toThrow('without a path');
    expect(() => parseApiBaseUrl('ftp://api.example.com')).toThrow('http or https');
  });
});
