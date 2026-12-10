import { describe, expect, it } from 'vitest';
import { ApiError } from '@/services/api';
import { shouldRetryQuery } from './query-client';

const error = (status: number) => new ApiError({ status, code: 'x', message: 'x' });

describe('shouldRetryQuery', () => {
  it('retries network and availability failures twice', () => {
    expect(shouldRetryQuery(0, error(0))).toBe(true);
    expect(shouldRetryQuery(1, error(503))).toBe(true);
    expect(shouldRetryQuery(2, error(503))).toBe(false);
  });

  it('does not retry client errors', () => {
    expect(shouldRetryQuery(0, error(401))).toBe(false);
    expect(shouldRetryQuery(0, error(404))).toBe(false);
  });
});
