import {
  ApiError,
  apiRequest,
  endpoints,
  type CursorPage,
  type CursorPageQuery,
  type Schemas,
} from '@/services/api';

export type Account = Schemas['AccountOutput'];
export type LoginResult = Schemas['LoginOutput'];
export type MfaProof = Schemas['MfaProofInput'];
export type Session = Schemas['SessionOutput'];

/** Browser clients always use the cookie transport; the API never returns a token for it. */
const transport = 'cookie' as const;

export const authApi = {
  signup: (input: { email: string; password: string }) =>
    apiRequest<Schemas['AcceptedOutput']>(endpoints.auth.signup, { method: 'POST', body: input }),

  login: (input: { email: string; password: string }) =>
    apiRequest<LoginResult>(endpoints.auth.login, {
      method: 'POST',
      body: { ...input, transport },
    }),

  completeMfa: (input: { challenge: string; proof: MfaProof }) =>
    apiRequest<LoginResult>(endpoints.auth.mfa, { method: 'POST', body: { ...input, transport } }),

  requestVerification: (email: string) =>
    apiRequest<Schemas['AcceptedOutput']>(endpoints.auth.verification, {
      method: 'POST',
      body: { email },
    }),

  confirmVerification: (token: string) =>
    apiRequest<void>(endpoints.auth.verificationConfirm, { method: 'POST', body: { token } }),

  requestPasswordReset: (email: string) =>
    apiRequest<Schemas['AcceptedOutput']>(endpoints.auth.passwordReset, {
      method: 'POST',
      body: { email },
    }),

  confirmPasswordReset: (input: { token: string; new_password: string }) =>
    apiRequest<void>(endpoints.auth.passwordResetConfirm, { method: 'POST', body: input }),

  /** @returns The signed-in account, or `null` when no valid session exists (401). */
  getCurrentAccount: async (signal?: AbortSignal): Promise<Account | null> => {
    try {
      return await apiRequest<Account>(endpoints.account.root, { signal });
    } catch (error) {
      if (error instanceof ApiError && error.isUnauthenticated) return null;
      throw error;
    }
  },

  listSessions: (query: CursorPageQuery, signal?: AbortSignal) =>
    apiRequest<CursorPage<Session>>(endpoints.sessions.root, { query, signal }),

  revokeSession: (sessionId: string) =>
    apiRequest<void>(endpoints.sessions.one(sessionId), { method: 'DELETE' }),

  revokeAllSessions: () => apiRequest<void>(endpoints.sessions.root, { method: 'DELETE' }),
};
