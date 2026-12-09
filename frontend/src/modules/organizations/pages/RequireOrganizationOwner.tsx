import { Outlet } from 'react-router';
import { AccessDenied } from '@/shared/components';
import { useCurrentOrganization } from '../hooks/useOrganizations';

/** Route guard for owner-only organization pages. */
export const RequireOrganizationOwner = () => {
  const { permissions } = useCurrentOrganization();
  if (permissions.role !== 'owner') {
    return <AccessDenied description="Only the organization owner can open this page." />;
  }
  return <Outlet />;
};
