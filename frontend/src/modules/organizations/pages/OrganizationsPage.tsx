import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useSignedInAccount } from '@/modules/auth';
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  LoadMore,
  LoadingSkeleton,
  PageHeader,
} from '@/shared/components';
import { shortId } from '@/shared/utils/format';
import { CreateOrganizationDialog } from '../components/CreateOrganizationDialog';
import { useOrganizationList } from '../hooks/useOrganizations';
import { organizationRole } from '../permissions/organization-permissions';

export const OrganizationsPage = () => {
  const account = useSignedInAccount();
  const organizations = useOrganizationList();
  const [creating, setCreating] = useState(false);

  const createButton = (
    <Button onClick={() => setCreating(true)}>
      <Plus className="size-4" aria-hidden /> New organization
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Organizations"
        description="Organizations you own or belong to."
        actions={createButton}
      />
      {organizations.isPending ? (
        <LoadingSkeleton />
      ) : organizations.isError ? (
        <ErrorState error={organizations.error} onRetry={() => void organizations.refetch()} />
      ) : organizations.items.length === 0 ? (
        <EmptyState
          title="No organizations yet"
          description="Create an organization to start writing posts and sharing files."
          action={createButton}
        />
      ) : (
        <>
          <DataTable
            caption="Organizations"
            rows={organizations.items}
            rowKey={(row) => row.id}
            columns={[
              {
                key: 'name',
                header: 'Name',
                cell: (row) => (
                  <Link
                    to={`/organizations/${row.id}`}
                    className="text-brand-700 font-medium hover:underline"
                  >
                    {row.name}
                  </Link>
                ),
              },
              {
                key: 'role',
                header: 'Your role',
                cell: (row) =>
                  organizationRole(row, account.id) === 'owner' ? (
                    <Badge tone="brand">Owner</Badge>
                  ) : (
                    <Badge>Member</Badge>
                  ),
              },
              {
                key: 'id',
                header: 'ID',
                cell: (row) => (
                  <code title={row.id} className="text-muted text-xs">
                    {shortId(row.id)}
                  </code>
                ),
              },
            ]}
          />
          <LoadMore
            hasMore={organizations.hasNextPage}
            loading={organizations.isFetchingNextPage}
            onLoadMore={() => void organizations.fetchNextPage()}
          />
        </>
      )}
      <CreateOrganizationDialog open={creating} onClose={() => setCreating(false)} />
    </>
  );
};
