import { describe, expect, it } from 'vitest';
import { ApiError, apiErrorFromResponse, describeError, networkError } from './api-error';

describe('apiErrorFromResponse', () => {
  it('reads code, message, request ID, and Retry-After from the error envelope', async () => {
    const response = new Response(
      JSON.stringify({
        error: { code: 'rate_limited', message: 'Slow down.' },
        request_id: 'req-1',
      }),
      {
        status: 429,
        headers: { 'Retry-After': '60' },
      },
    );
    const error = await apiErrorFromResponse(response);
    expect(error).toMatchObject({
      status: 429,
      code: 'rate_limited',
      message: 'Slow down.',
      requestId: 'req-1',
      retryAfterSeconds: 60,
    });
  });

  it('maps a body without an envelope to unexpected_response', async () => {
    const error = await apiErrorFromResponse(
      new Response('<html>bad gateway</html>', { status: 502, headers: { 'x-request-id': 'r2' } }),
    );
    expect(error).toMatchObject({ status: 502, code: 'unexpected_response', requestId: 'r2' });
  });
});

describe('describeError', () => {
  it('adds the wait time to rate-limit messages', () => {
    expect(
      describeError(
        new ApiError({ status: 429, code: 'rate_limited', message: 'x', retryAfterSeconds: 30 }),
      ),
    ).toContain('30 seconds');
  });

  it('explains version conflicts', () => {
    expect(
      describeError(new ApiError({ status: 409, code: 'conflict', message: 'Conflict' })),
    ).toContain('Reload');
  });

  it('mentions recent sign-in for forbidden actions', () => {
    expect(
      describeError(new ApiError({ status: 403, code: 'forbidden', message: 'Forbidden' })),
    ).toContain('5 minutes');
  });

  it('returns the server message for other codes', () => {
    expect(
      describeError(
        new ApiError({ status: 400, code: 'invalid_input', message: 'The request is invalid.' }),
      ),
    ).toBe('The request is invalid.');
  });

  it('describes network failures', () => {
    expect(networkError()).toMatchObject({ status: 0, code: 'network_error' });
  });
});
