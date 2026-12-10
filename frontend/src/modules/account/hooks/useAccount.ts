import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi } from '@/modules/auth';
import { useCursorList } from '@/shared/hooks/useCursorList';
import { accountApi } from '../api/account.api';

export const accountKeys = {
  profile: ['account', 'profile'] as const,
  sessions: ['account', 'sessions'] as const,
  identities: ['account', 'identities'] as const,
};

export const useOwnProfile = () =>
  useQuery({
    queryKey: accountKeys.profile,
    queryFn: ({ signal }) => accountApi.getProfile(signal),
  });

export const useSaveProfile = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountApi.saveProfile,
    onSuccess: (profile) => {
      queryClient.setQueryData(accountKeys.profile, profile);
      // Organization user lists show profiles.
      void queryClient.invalidateQueries({ queryKey: ['organization-users'] });
    },
    onError: () => void queryClient.invalidateQueries({ queryKey: accountKeys.profile }),
  });
};

export const useSessionList = () =>
  useCursorList({
    queryKey: accountKeys.sessions,
    fetchPage: (query, signal) => authApi.listSessions(query, signal),
  });

export const useRevokeSession = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: authApi.revokeSession,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: accountKeys.sessions }),
  });
};

export const useIdentities = () =>
  useQuery({
    queryKey: accountKeys.identities,
    queryFn: ({ signal }) => accountApi.listIdentities(signal),
  });

export const useUnlinkIdentity = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountApi.unlinkIdentity,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: accountKeys.identities }),
  });
};
