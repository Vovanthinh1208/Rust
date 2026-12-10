import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorBody, jsonResponse } from '../../../tests/helpers/render';
import { ApiError } from './api-error';
import { apiRequest, onUnauthorized } from './client';

const mockFetch = (response: Response | Error | DOMException) => {
  const fetchMock = vi.fn<typeof fetch>(() =>
    response instanceof Response ? Promise.resolve(response) : Promise.reject(response),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

afterEach(() => vi.unstubAllGlobals());

describe('apiRequest', () => {
  it('sends JSON with the session cookie and returns the parsed body', async () => {
    const fetchMock = mockFetch(jsonResponse(200, { id: 'a' }));
    const result = await apiRequest<{ id: string }>('/api/v1/organizations', {
      method: 'POST',
      body: { name: 'Acme' },
    });

    expect(result).toEqual({ id: 'a' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/v1/organizations');
    expect(init?.credentials).toBe('include');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe('{"name":"Acme"}');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
  });

  it('appends query parameters and skips empty values', async () => {
    const fetchMock = mockFetch(jsonResponse(200, { items: [] }));
    await apiRequest('/api/v1/sessions', { query: { limit: 25, cursor: null, state: 'draft' } });
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/v1/sessions?limit=25&state=draft');
  });

  it('returns undefined for 204 responses', async () => {
    mockFetch(new Response(null, { status: 204 }));
    await expect(apiRequest('/api/v1/sessions/x', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('throws ApiError and notifies unauthorized listeners on 401', async () => {
    mockFetch(jsonResponse(401, errorBody('unauthenticated', 'Authentication is required.')));
    const listener = vi.fn();
    const unsubscribe = onUnauthorized(listener);

    const error = await apiRequest('/api/v1/account').catch((caught: unknown) => caught);
    unsubscribe();

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 401, code: 'unauthenticated' });
    expect(listener).toHaveBeenCalledOnce();
  });

  it('does not notify unauthorized listeners on 403', async () => {
    mockFetch(jsonResponse(403, errorBody('forbidden', 'Forbidden.')));
    const listener = vi.fn();
    const unsubscribe = onUnauthorized(listener);
    await apiRequest('/api/v1/organizations/x/api-clients').catch(() => undefined);
    unsubscribe();
    expect(listener).not.toHaveBeenCalled();
  });

  it('maps fetch failures to a network_error', async () => {
    mockFetch(new TypeError('Failed to fetch'));
    await expect(apiRequest('/api/v1/account')).rejects.toMatchObject({
      code: 'network_error',
      status: 0,
    });
  });

  it('rethrows aborts unchanged so callers can ignore them', async () => {
    mockFetch(new DOMException('aborted', 'AbortError'));
    await expect(apiRequest('/api/v1/account')).rejects.toMatchObject({ name: 'AbortError' });
  });
});
