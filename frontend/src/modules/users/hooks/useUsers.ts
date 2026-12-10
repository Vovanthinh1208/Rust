import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useCursorList } from '@/shared/hooks/useCursorList';
import { usersApi } from '../api/users.api';

/** The organizations module invalidates `['organization-users', id]` after membership changes. */
export const userKeys = {
  all: (organizationId: string) => ['organization-users', organizationId] as const,
  list: (organizationId: string) => [...userKeys.all(organizationId), 'list'] as const,
  search: (organizationId: string, q: string, page: number) =>
    [...userKeys.all(organizationId), 'search', q, page] as const,
  detail: (organizationId: string, accountId: string) =>
    [...userKeys.all(organizationId), 'detail', accountId] as const,
};

export const SEARCH_PAGE_SIZE = 20;

export const useUserList = (organizationId: string) =>
  useCursorList({
    queryKey: userKeys.list(organizationId),
    fetchPage: (query, signal) => usersApi.list(organizationId, query, signal),
  });

export const useUserSearch = (organizationId: string, q: string, page: number) =>
  useQuery({
    queryKey: userKeys.search(organizationId, q, page),
    queryFn: ({ signal }) =>
      usersApi.search(organizationId, { q, page, per_page: SEARCH_PAGE_SIZE }, signal),
    enabled: q.length > 0,
    placeholderData: keepPreviousData,
  });

export const useUserProfile = (organizationId: string, accountId: string) =>
  useQuery({
    queryKey: userKeys.detail(organizationId, accountId),
    queryFn: ({ signal }) => usersApi.get(organizationId, accountId, signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
