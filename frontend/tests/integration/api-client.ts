/**
 * Minimal HTTP client for integration tests against the real Axum API.
 * It behaves like the browser: it keeps the session cookie and sends the app Origin.
 */
export const API_URL = process.env.INTEGRATION_API_URL ?? 'http://127.0.0.1:8080';
export const APP_ORIGIN = process.env.INTEGRATION_APP_ORIGIN ?? 'http://localhost:5173';
export const MAILPIT_URL = process.env.INTEGRATION_MAILPIT_URL ?? 'http://127.0.0.1:8029';

export type ApiResult<T> = { status: number; body: T; headers: Headers };

export class BrowserLikeClient {
  private cookie: string | null = null;

  async request<T = unknown>(
    method: string,
    path: string,
    options: { body?: unknown; origin?: string | null } = {},
  ): Promise<ApiResult<T>> {
    const headers = new Headers({ Accept: 'application/json' });
    const origin = options.origin === undefined ? APP_ORIGIN : options.origin;
    if (origin) headers.set('Origin', origin);
    if (this.cookie) headers.set('Cookie', this.cookie);
    if (options.body !== undefined) headers.set('Content-Type', 'application/json');

    const response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    for (const setCookie of response.headers.getSetCookie()) {
      const [pair] = setCookie.split(';');
      if (!pair) continue;
      const [name, value] = pair.split('=');
      if (name === 'session' || name === '__Host-session')
        this.cookie = value ? `${name}=${value}` : null;
    }
    const text = await response.text();
    return {
      status: response.status,
      body: (text ? JSON.parse(text) : undefined) as T,
      headers: response.headers,
    };
  }

  get hasSessionCookie() {
    return this.cookie !== null;
  }
}

/** Waits for a mail to `address` in Mailpit and returns the token of its fragment link. */
export const waitForMailToken = async (address: string, linkPath: string, timeoutMs = 45_000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const search = await fetch(
      `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`,
    );
    const result = (await search.json()) as { messages: { ID: string }[] };
    for (const message of result.messages) {
      const detail = (await (
        await fetch(`${MAILPIT_URL}/api/v1/message/${message.ID}`)
      ).json()) as { Text: string; HTML: string };
      const match = `${detail.Text}\n${detail.HTML}`.match(
        new RegExp(`${linkPath}#token=([A-Za-z0-9._~-]+)`),
      );
      if (match?.[1]) return match[1];
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(
    `No ${linkPath} mail for ${address} within ${timeoutMs} ms. Is the worker running?`,
  );
};
