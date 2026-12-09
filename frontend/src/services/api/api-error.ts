/** Error codes that the API returns in `{ error: { code } }`. See src/http/error.rs. */
export type KnownApiErrorCode =
  | 'invalid_input'
  | 'unauthenticated'
  | 'forbidden'
  | 'csrf_rejected'
  | 'not_found'
  | 'conflict'
  | 'rate_limited'
  | 'file_too_large'
  | 'file_quota_exceeded'
  | 'human_verification_failed'
  | 'human_verification_unavailable'
  | 'integration_unavailable'
  | 'provider_unavailable'
  | 'storage_unavailable'
  | 'transfer_timeout'
  | 'unavailable'
  | 'maintenance'
  | 'internal_error';

/** Codes produced on the client when no API error envelope exists. */
export type ClientErrorCode = 'network_error' | 'unexpected_response';

export type ApiErrorCode = KnownApiErrorCode | ClientErrorCode | (string & {});

/** One normalized error type for every failed API call. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly requestId: string | null;
  readonly retryAfterSeconds: number | null;

  constructor(options: {
    status: number;
    code: ApiErrorCode;
    message: string;
    requestId?: string | null;
    retryAfterSeconds?: number | null;
  }) {
    super(options.message);
    this.name = 'ApiError';
    this.status = options.status;
    this.code = options.code;
    this.requestId = options.requestId ?? null;
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
  }

  get isUnauthenticated() {
    return this.status === 401;
  }
}

const isErrorEnvelope = (
  body: unknown,
): body is { error: { code: string; message: string }; request_id?: string } => {
  if (typeof body !== 'object' || body === null || !('error' in body)) return false;
  const error = (body as { error: unknown }).error;
  return (
    typeof error === 'object' &&
    error !== null &&
    typeof (error as { code?: unknown }).code === 'string' &&
    typeof (error as { message?: unknown }).message === 'string'
  );
};

const parseRetryAfter = (value: string | null) => {
  if (value === null) return null;
  const seconds = Number.parseInt(value, 10);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
};

/** Converts a non-2xx response into an ApiError. It reads the body at most once. */
export const apiErrorFromResponse = async (response: Response): Promise<ApiError> => {
  const requestId = response.headers.get('x-request-id');
  const retryAfterSeconds = parseRetryAfter(response.headers.get('retry-after'));
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (isErrorEnvelope(body)) {
    return new ApiError({
      status: response.status,
      code: body.error.code,
      message: body.error.message,
      requestId: body.request_id ?? requestId,
      retryAfterSeconds,
    });
  }
  return new ApiError({
    status: response.status,
    code: 'unexpected_response',
    message: `The server returned HTTP ${response.status}.`,
    requestId,
    retryAfterSeconds,
  });
};

export const networkError = () =>
  new ApiError({
    status: 0,
    code: 'network_error',
    message: 'The API cannot be reached. Check your connection and that the API is running.',
  });

/** Text for the user. Server messages are safe to show; they never contain internal details. */
export const describeError = (error: unknown): string => {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'rate_limited':
        return error.retryAfterSeconds
          ? `Too many attempts. Wait ${error.retryAfterSeconds} seconds.`
          : 'Too many attempts. Wait a moment.';
      case 'forbidden':
        return 'You are not allowed to do this. Sensitive actions also need a sign-in within the last 5 minutes: sign out, sign in again, and retry.';
      case 'conflict':
        return 'Someone changed this item. Reload it and apply your change again.';
      case 'integration_unavailable':
        return 'This feature is not available: the server has not configured the integration.';
      case 'csrf_rejected':
        return 'The API rejected this origin. Add the app origin to ALLOWED_ORIGINS.';
      default:
        return error.message;
    }
  }
  if (error instanceof Error) return error.message;
  return 'An unexpected error occurred.';
};
