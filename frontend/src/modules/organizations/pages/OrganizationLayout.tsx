import { NavLink, Outlet } from 'react-router';
import { useSignedInAccount } from '@/modules/auth';
import { ApiError } from '@/services/api';
import { Badge, EmptyState, ErrorState, LoadingSkeleton } from '@/shared/components';
import { cn } from '@/shared/utils/cn';
import { useOrganization, useOrganizationId } from '../hooks/useOrganizations';
import { organizationPermissions } from '../permissions/organization-permissions';

/** Loads the route's organization once and renders its section navigation. */
export const OrganizationLayout = () => {
  const organizationId = useOrganizationId();
  const account = useSignedInAccount();
  const organization = useOrganization(organizationId);

  if (organization.isPending) return <LoadingSkeleton rows={6} />;
  if (organization.isError) {
    // The API answers 404 for organizations that do not exist and for non-members alike.
    if (organization.error instanceof ApiError && organization.error.status === 404) {
      return (
        <EmptyState
          title="Organization not found"
          description="It does not exist, or you are not a member."
        />
      );
    }
    return <ErrorState error={organization.error} onRetry={() => void organization.refetch()} />;
  }

  const permissions = organizationPermissions(organization.data, account.id);
  const base = `/organizations/${organizationId}`;
  const tabs = [
    { to: base, label: 'Overview', end: true },
    { to: `${base}/posts`, label: 'Posts' },
    { to: `${base}/members`, label: 'Members' },
    { to: `${base}/files`, label: 'Files' },
    ...(permissions.canManageApiClients
      ? [{ to: `${base}/api-clients`, label: 'API clients' }]
      : []),
  ];

  return (
    <div>
      <div className="text-muted mb-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-ink font-medium">{organization.data.name}</span>
        <Badge tone={permissions.role === 'owner' ? 'brand' : 'neutral'}>
          {permissions.role === 'owner' ? 'Owner' : 'Member'}
        </Badge>
      </div>
      <nav
        aria-label="Organization sections"
        className="border-border -mx-1 mb-6 flex gap-1 overflow-x-auto border-b"
      >
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              cn(
                'shrink-0 border-b-2 px-3 py-2 text-sm font-medium',
                isActive
                  ? 'border-brand-600 text-brand-700'
                  : 'text-muted hover:text-ink border-transparent',
              )
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
};
