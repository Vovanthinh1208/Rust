import {
  apiRequest,
  endpoints,
  type CursorPage,
  type CursorPageQuery,
  type Schemas,
  type SearchPageQuery,
} from '@/services/api';

export type Profile = Schemas['ProfileOutput'];
export type ProfileSearchResult = Schemas['ProfileSearchOutput'];

/** Organization user directory: profiles of current members only. */
export const usersApi = {
  list: (organizationId: string, query: CursorPageQuery, signal?: AbortSignal) =>
    apiRequest<CursorPage<Profile>>(endpoints.users.root(organizationId), { query, signal }),
  search: (organizationId: string, query: SearchPageQuery, signal?: AbortSignal) =>
    apiRequest<ProfileSearchResult>(endpoints.users.search(organizationId), { query, signal }),
  get: (organizationId: string, accountId: string, signal?: AbortSignal) =>
    apiRequest<Profile>(endpoints.users.one(organizationId, accountId), { signal }),
};
