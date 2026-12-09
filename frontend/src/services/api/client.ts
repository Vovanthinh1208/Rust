import { appConfig } from '@/shared/config/env';
import { ApiError, apiErrorFromResponse, networkError } from './api-error';
import { toQueryString, type QueryValue } from './query-string';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export type ApiRequestOptions = {
  method?: HttpMethod;
  query?: Record<string, QueryValue>;
  body?: unknown;
  signal?: AbortSignal;
};

type UnauthorizedListener = (error: ApiError) => void;
const unauthorizedListeners = new Set<UnauthorizedListener>();

/**
 * Registers a listener for 401 responses (session missing, expired, or revoked).
 * @returns A function that removes the listener.
 */
export const onUnauthorized = (listener: UnauthorizedListener) => {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
};

export const buildApiUrl = (path: string, query?: Record<string, QueryValue>) =>
  `${appConfig.apiBaseUrl}${path}${toQueryString(query)}`;

/**
 * Sends one request to the Axum API and returns the parsed JSON body.
 * The browser sends the HttpOnly session cookie (`credentials: 'include'`); no token is
 * readable from JavaScript. Unsafe methods carry the browser's Origin header, which the API
 * checks against ALLOWED_ORIGINS (CSRF protection).
 * @returns The JSON body, or `undefined` for 204/202 responses without a body.
 * @throws {ApiError} For network failures and every non-2xx response.
 */
export const apiRequest = async <T>(path: string, options: ApiRequestOptions = {}): Promise<T> => {
  const headers = new Headers({ Accept: 'application/json' });
  let body: string | undefined;
  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(buildApiUrl(path, options.query), {
      method: options.method ?? 'GET',
      headers,
      body,
      credentials: 'include',
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw networkError();
  }

  if (!response.ok) {
    const error = await apiErrorFromResponse(response);
    if (error.isUnauthenticated) {
      for (const listener of unauthorizedListeners) listener(error);
    }
    throw error;
  }

  if (response.status === 204) return undefined as T;
  const text = await response.text();
  if (text === '') return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError({
      status: response.status,
      code: 'unexpected_response',
      message: 'The server returned a response that is not JSON.',
      requestId: response.headers.get('x-request-id'),
    });
  }
};
