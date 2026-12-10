import { vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import { ToastProvider } from '@/shared/components';

/** Renders routes with a fresh query cache and toasts, as the app does. */
export const renderRoutes = (routes: RouteObject[], initialPath: string) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createMemoryRouter(routes, { initialEntries: [initialPath] });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { ...view, router, queryClient };
};

export const renderElement = (element: ReactElement) => renderRoutes([{ path: '*', element }], '/');

/** A fetch Response with a JSON body. */
export const jsonResponse = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });

export const errorBody = (code: string, message: string) => ({
  error: { code, message },
  request_id: '0190',
});

type RouteHandler = (init: RequestInit | undefined, url: URL) => Response;

/**
 * Replaces fetch with a small route table keyed by "METHOD /path" (query ignored).
 * Unmatched requests fail the test loudly.
 */
export const stubApi = (routes: Record<string, RouteHandler | Response>) => {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const fetchMock = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const method = init?.method ?? 'GET';
    const key = `${method} ${url.pathname}`;
    calls.push({
      method,
      path: url.pathname,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const route = routes[key];
    if (!route) throw new Error(`Unexpected request: ${key}`);
    return typeof route === 'function' ? route(init, url) : route.clone();
  };
  vi.stubGlobal('fetch', vi.fn(fetchMock));
  return calls;
};
