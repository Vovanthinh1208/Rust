import { describe, expect, it } from 'vitest';
import { toQueryString } from './query-string';

describe('toQueryString', () => {
  it('encodes values and omits empty ones', () => {
    expect(toQueryString({ q: 'a b&c', page: 2, cursor: undefined, empty: '' })).toBe(
      '?q=a+b%26c&page=2',
    );
  });

  it('returns an empty string without values', () => {
    expect(toQueryString(undefined)).toBe('');
    expect(toQueryString({ cursor: null })).toBe('');
  });
});
