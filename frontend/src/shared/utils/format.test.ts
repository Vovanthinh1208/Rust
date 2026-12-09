import { describe, expect, it } from 'vitest';
import { formatBytes, shortId } from './format';

describe('formatBytes', () => {
  it('formats binary units', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(104_857_600)).toBe('100 MB');
  });

  it('rejects invalid input', () => {
    expect(formatBytes(-1)).toBe('—');
  });
});

describe('shortId', () => {
  it('keeps the first eight characters', () => {
    expect(shortId('0190a1b2-c3d4')).toBe('0190a1b2');
  });
});
