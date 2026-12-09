import type { Organization } from '../api/organizations.api';

/**
 * Organization roles of the API's Cedar policy: the owner manages; members read and contribute.
 * The API enforces every rule again. These helpers only decide what the UI shows.
 */
export type OrganizationRole = 'owner' | 'member';

export const organizationRole = (
  organization: Organization,
  accountId: string,
): OrganizationRole => (organization.owner_id === accountId ? 'owner' : 'member');

export const organizationPermissions = (organization: Organization, accountId: string) => {
  const isOwner = organizationRole(organization, accountId) === 'owner';
  return {
    role: organizationRole(organization, accountId),
    canRename: isOwner,
    canManageMembers: isOwner,
    canManageApiClients: isOwner,
    /** Owners can delete any attachment; uploaders can delete their own. */
    canDeleteFile: (uploaderId: string) => isOwner || uploaderId === accountId,
    /** Authors and owners can read drafts and edit or delete posts. */
    canEditPost: (authorId: string) => isOwner || authorId === accountId,
    /** Comment author, post author, or owner. */
    canDeleteComment: (comment: { authorId: string; postAuthorId: string }) =>
      isOwner || comment.authorId === accountId || comment.postAuthorId === accountId,
  };
};

export type OrganizationPermissions = ReturnType<typeof organizationPermissions>;
