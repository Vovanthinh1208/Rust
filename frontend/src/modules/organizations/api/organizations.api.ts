import {
  apiRequest,
  endpoints,
  type CursorPage,
  type CursorPageQuery,
  type Schemas,
} from '@/services/api';

export type Organization = Schemas['OrganizationOutput'];

export const organizationsApi = {
  list: (query: CursorPageQuery, signal?: AbortSignal) =>
    apiRequest<CursorPage<Organization>>(endpoints.organizations.root, { query, signal }),
  get: (organizationId: string, signal?: AbortSignal) =>
    apiRequest<Organization>(endpoints.organizations.one(organizationId), { signal }),
  create: (input: { name: string }) =>
    apiRequest<Organization>(endpoints.organizations.root, { method: 'POST', body: input }),
  rename: (organizationId: string, input: { name: string; expected_version: number }) =>
    apiRequest<Organization>(endpoints.organizations.one(organizationId), {
      method: 'PUT',
      body: input,
    }),
  /** Owner only, with recent authentication. The account must already exist. */
  addMember: (organizationId: string, accountId: string) =>
    apiRequest<void>(endpoints.organizations.member(organizationId, accountId), { method: 'PUT' }),
  /** Owner only, with recent authentication. The owner membership cannot be removed. */
  removeMember: (organizationId: string, accountId: string) =>
    apiRequest<void>(endpoints.organizations.member(organizationId, accountId), {
      method: 'DELETE',
    }),
};
