import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { currentSession } from '@/services/auth/current-session';
import { authApi, type LoginResult, type MfaProof } from '../api/auth.api';

export const currentAccountQueryKey = ['auth', 'current-account'] as const;

/** The signed-in account. `data` is `null` when nobody is signed in. */
export const useCurrentAccount = () =>
  useQuery({
    queryKey: currentAccountQueryKey,
    queryFn: ({ signal }) => authApi.getCurrentAccount(signal),
    staleTime: 60_000,
  });

/**
 * Marks the browser as signed out: the account becomes `null` first, so route guards
 * redirect, and then every other cached server response is removed.
 */
export const resetToSignedOut = (queryClient: QueryClient) => {
  currentSession.clear();
  queryClient.setQueryData(currentAccountQueryKey, null);
  queryClient.removeQueries({
    predicate: (query) => query.queryKey[0] !== currentAccountQueryKey[0],
  });
};

const useAfterLogin = () => {
  const queryClient = useQueryClient();
  return async (result: LoginResult) => {
    if (result.status === 'authenticated') {
      currentSession.set(result.session_id);
      queryClient.clear();
      await queryClient.fetchQuery({
        queryKey: currentAccountQueryKey,
        queryFn: () => authApi.getCurrentAccount(),
      });
    }
    return result;
  };
};

/** Password login. The result is either `authenticated` or `mfa_required` with a challenge. */
export const useLogin = () => {
  const afterLogin = useAfterLogin();
  return useMutation({
    mutationFn: async (input: { email: string; password: string }) =>
      afterLogin(await authApi.login(input)),
  });
};

export const useCompleteMfa = () => {
  const afterLogin = useAfterLogin();
  return useMutation({
    mutationFn: async (input: { challenge: string; proof: MfaProof }) =>
      afterLogin(await authApi.completeMfa(input)),
  });
};

/**
 * Signs out. It revokes the current session when its ID is known; otherwise it revokes all
 * sessions of the account, because the API cannot identify "this" session another way.
 */
export const useSignOut = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (options: { everywhere?: boolean } = {}) => {
      const sessionId = currentSession.get();
      if (options.everywhere || !sessionId) await authApi.revokeAllSessions();
      else await authApi.revokeSession(sessionId);
    },
    onSettled: () => resetToSignedOut(queryClient),
  });
};

/**
 * Forgets the local session after the server revoked it (password, MFA, or recovery-code
 * changes revoke every session and clear the cookie). Route guards then show sign-in.
 */
export const useClearLocalSession = () => {
  const queryClient = useQueryClient();
  return () => resetToSignedOut(queryClient);
};
