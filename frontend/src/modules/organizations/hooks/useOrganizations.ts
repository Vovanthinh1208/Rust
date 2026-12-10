import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { useSignedInAccount } from '@/modules/auth';
import { useCursorList } from '@/shared/hooks/useCursorList';
import { organizationsApi } from '../api/organizations.api';
import { organizationPermissions } from '../permissions/organization-permissions';

export const organizationKeys = {
  all: ['organizations'] as const,
  list: () => [...organizationKeys.all, 'list'] as const,
  detail: (organizationId: string) => [...organizationKeys.all, 'detail', organizationId] as const,
};

export const useOrganizationList = () =>
  useCursorList({
    queryKey: organizationKeys.list(),
    fetchPage: (query, signal) => organizationsApi.list(query, signal),
  });

export const useOrganization = (organizationId: string) =>
  useQuery({
    queryKey: organizationKeys.detail(organizationId),
    queryFn: ({ signal }) => organizationsApi.get(organizationId, signal),
  });

/** The `:organizationId` route parameter. Organization routes always define it. */
export const useOrganizationId = () => {
  const { organizationId } = useParams();
  if (!organizationId) throw new Error('This route needs an :organizationId parameter.');
  return organizationId;
};

/**
 * The organization of the current route with the signed-in account's permissions.
 * Use it below OrganizationLayout, which renders only after the organization loads.
 */
export const useCurrentOrganization = () => {
  const organizationId = useOrganizationId();
  const account = useSignedInAccount();
  const { data } = useOrganization(organizationId);
  if (!data) throw new Error('useCurrentOrganization must be used below OrganizationLayout.');
  return { organization: data, account, permissions: organizationPermissions(data, account.id) };
};

export const useCreateOrganization = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: organizationsApi.create,
    onSuccess: (organization) => {
      queryClient.setQueryData(organizationKeys.detail(organization.id), organization);
      void queryClient.invalidateQueries({ queryKey: organizationKeys.list() });
    },
  });
};

export const useRenameOrganization = (organizationId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; expected_version: number }) =>
      organizationsApi.rename(organizationId, input),
    onSuccess: (organization) => {
      queryClient.setQueryData(organizationKeys.detail(organizationId), organization);
      void queryClient.invalidateQueries({ queryKey: organizationKeys.list() });
    },
    onError: () =>
      void queryClient.invalidateQueries({ queryKey: organizationKeys.detail(organizationId) }),
  });
};

/** Membership changes also change the organization's user list (`['organization-users', id]`). */
export const useMemberMutations = (organizationId: string) => {
  const queryClient = useQueryClient();
  const invalidateUsers = () =>
    void queryClient.invalidateQueries({ queryKey: ['organization-users', organizationId] });
  return {
    add: useMutation({
      mutationFn: (accountId: string) => organizationsApi.addMember(organizationId, accountId),
      onSuccess: invalidateUsers,
    }),
    remove: useMutation({
      mutationFn: (accountId: string) => organizationsApi.removeMember(organizationId, accountId),
      onSuccess: invalidateUsers,
    }),
  };
};
