import { describe, expect, it } from 'vitest';
import { organizationPermissions, organizationRole } from './organization-permissions';

const organization = { id: 'org', name: 'Acme', owner_id: 'owner', version: 1 };

describe('organizationPermissions', () => {
  it('gives the owner every management permission', () => {
    const permissions = organizationPermissions(organization, 'owner');
    expect(permissions.role).toBe('owner');
    expect(
      permissions.canRename && permissions.canManageMembers && permissions.canManageApiClients,
    ).toBe(true);
    expect(permissions.canEditPost('someone-else')).toBe(true);
    expect(permissions.canDeleteFile('someone-else')).toBe(true);
  });

  it('limits a member to their own content', () => {
    const permissions = organizationPermissions(organization, 'member');
    expect(organizationRole(organization, 'member')).toBe('member');
    expect(
      permissions.canManageMembers || permissions.canManageApiClients || permissions.canRename,
    ).toBe(false);
    expect(permissions.canEditPost('member')).toBe(true);
    expect(permissions.canEditPost('other')).toBe(false);
    expect(permissions.canDeleteFile('member')).toBe(true);
    expect(permissions.canDeleteFile('other')).toBe(false);
  });

  it('lets the post author delete comments on their post', () => {
    const permissions = organizationPermissions(organization, 'member');
    expect(permissions.canDeleteComment({ authorId: 'other', postAuthorId: 'member' })).toBe(true);
    expect(permissions.canDeleteComment({ authorId: 'member', postAuthorId: 'other' })).toBe(true);
    expect(permissions.canDeleteComment({ authorId: 'other', postAuthorId: 'other' })).toBe(false);
  });
});
