/**
 * Remembers the ID of the browser's current session so that sign-out can revoke exactly it
 * (`DELETE /api/v1/sessions/{session_id}`). The API has no "current session" route for this.
 * The session ID is not a credential: the credential stays in the HttpOnly cookie, which
 * JavaScript cannot read. Losing this value only disables single-session sign-out.
 */
const STORAGE_KEY = 'axumkit.current-session-id';

export const currentSession = {
  get: () => window.localStorage.getItem(STORAGE_KEY),
  set: (sessionId: string) => window.localStorage.setItem(STORAGE_KEY, sessionId),
  clear: () => window.localStorage.removeItem(STORAGE_KEY),
};
