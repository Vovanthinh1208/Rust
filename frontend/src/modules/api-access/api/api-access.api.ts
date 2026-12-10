import {
  apiRequest,
  endpoints,
  type CursorPage,
  type CursorPageQuery,
  type Schemas,
} from '@/services/api';

export type ApiClient = Schemas['ApiClientOutput'];
export type ApiScope = Schemas['ApiScope'];
export type ApiKey = Schemas['ApiKeyOutput'];
export type IssuedApiKey = Schemas['IssuedApiKeyOutput'];

export const API_SCOPES: { value: ApiScope; label: string }[] = [
  { value: 'organizations:read', label: 'Read organization metadata' },
  { value: 'posts:read', label: 'Read published posts' },
];

/** Owner-only management of organization API clients. Writes need a sign-in within 5 minutes. */
export const apiAccessApi = {
  listClients: (organizationId: string, query: CursorPageQuery, signal?: AbortSignal) =>
    apiRequest<CursorPage<ApiClient>>(endpoints.apiClients.root(organizationId), { query, signal }),
  getClient: (organizationId: string, clientId: string, signal?: AbortSignal) =>
    apiRequest<ApiClient>(endpoints.apiClients.one(organizationId, clientId), { signal }),
  createClient: (organizationId: string, input: { name: string; scopes: ApiScope[] }) =>
    apiRequest<ApiClient>(endpoints.apiClients.root(organizationId), {
      method: 'POST',
      body: input,
    }),
  updateClient: (
    organizationId: string,
    clientId: string,
    input: { name: string; scopes: ApiScope[] },
  ) =>
    apiRequest<ApiClient>(endpoints.apiClients.one(organizationId, clientId), {
      method: 'PUT',
      body: input,
    }),
  revokeClient: (organizationId: string, clientId: string) =>
    apiRequest<void>(endpoints.apiClients.one(organizationId, clientId), { method: 'DELETE' }),
  listKeys: (
    organizationId: string,
    clientId: string,
    query: CursorPageQuery,
    signal?: AbortSignal,
  ) =>
    apiRequest<CursorPage<ApiKey>>(endpoints.apiClients.keys(organizationId, clientId), {
      query,
      signal,
    }),
  issueKey: (
    organizationId: string,
    clientId: string,
    input: { name: string; expires_in_days: number },
  ) =>
    apiRequest<IssuedApiKey>(endpoints.apiClients.keys(organizationId, clientId), {
      method: 'POST',
      body: input,
    }),
  revokeKey: (organizationId: string, clientId: string, keyId: string) =>
    apiRequest<void>(endpoints.apiClients.key(organizationId, clientId, keyId), {
      method: 'DELETE',
    }),
};
