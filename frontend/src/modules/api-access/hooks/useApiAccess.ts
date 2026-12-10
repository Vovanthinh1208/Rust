import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCursorList } from '@/shared/hooks/useCursorList';
import { apiAccessApi, type ApiScope } from '../api/api-access.api';

export const apiAccessKeys = {
  all: (organizationId: string) => ['api-clients', organizationId] as const,
  list: (organizationId: string) => [...apiAccessKeys.all(organizationId), 'list'] as const,
  detail: (organizationId: string, clientId: string) =>
    [...apiAccessKeys.all(organizationId), 'detail', clientId] as const,
  keys: (organizationId: string, clientId: string) =>
    [...apiAccessKeys.detail(organizationId, clientId), 'keys'] as const,
};

export const useApiClientList = (organizationId: string) =>
  useCursorList({
    queryKey: apiAccessKeys.list(organizationId),
    fetchPage: (query, signal) => apiAccessApi.listClients(organizationId, query, signal),
  });

export const useApiClient = (organizationId: string, clientId: string) =>
  useQuery({
    queryKey: apiAccessKeys.detail(organizationId, clientId),
    queryFn: ({ signal }) => apiAccessApi.getClient(organizationId, clientId, signal),
  });

export const useApiKeyList = (organizationId: string, clientId: string) =>
  useCursorList({
    queryKey: apiAccessKeys.keys(organizationId, clientId),
    fetchPage: (query, signal) => apiAccessApi.listKeys(organizationId, clientId, query, signal),
  });

export const useApiClientMutations = (organizationId: string) => {
  const queryClient = useQueryClient();
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: apiAccessKeys.all(organizationId) });
  return {
    create: useMutation({
      mutationFn: (input: { name: string; scopes: ApiScope[] }) =>
        apiAccessApi.createClient(organizationId, input),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: (input: { clientId: string; name: string; scopes: ApiScope[] }) =>
        apiAccessApi.updateClient(organizationId, input.clientId, {
          name: input.name,
          scopes: input.scopes,
        }),
      onSuccess: refresh,
    }),
    revoke: useMutation({
      mutationFn: (clientId: string) => apiAccessApi.revokeClient(organizationId, clientId),
      onSuccess: refresh,
    }),
  };
};

export const useApiKeyMutations = (organizationId: string, clientId: string) => {
  const queryClient = useQueryClient();
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: apiAccessKeys.keys(organizationId, clientId) });
  return {
    issue: useMutation({
      mutationFn: (input: { name: string; expires_in_days: number }) =>
        apiAccessApi.issueKey(organizationId, clientId, input),
      onSuccess: refresh,
    }),
    revoke: useMutation({
      mutationFn: (keyId: string) => apiAccessApi.revokeKey(organizationId, clientId, keyId),
      onSuccess: refresh,
    }),
  };
};
