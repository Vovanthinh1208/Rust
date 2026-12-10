import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useCurrentOrganization } from '@/modules/organizations';
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  FormDialog,
  InlineError,
  LoadMore,
  LoadingSkeleton,
  PageHeader,
  useToast,
} from '@/shared/components';
import { ApiClientForm } from '../components/ApiClientForm';
import { useApiClientList, useApiClientMutations } from '../hooks/useApiAccess';

export const ApiClientsPage = () => {
  const { organization } = useCurrentOrganization();
  const clients = useApiClientList(organization.id);
  const { create } = useApiClientMutations(organization.id);
  const toast = useToast();
  const [creating, setCreating] = useState(false);

  const close = () => {
    create.reset();
    setCreating(false);
  };
  const createButton = (
    <Button onClick={() => setCreating(true)}>
      <Plus className="size-4" aria-hidden /> New client
    </Button>
  );

  return (
    <>
      <PageHeader
        title="API clients"
        description="Server applications that read this organization's data with API keys."
        actions={createButton}
      />
      {clients.isPending ? (
        <LoadingSkeleton />
      ) : clients.isError ? (
        <ErrorState error={clients.error} onRetry={() => void clients.refetch()} />
      ) : clients.items.length === 0 ? (
        <EmptyState
          title="No API clients"
          description="Create a client, then issue a key for it."
          action={createButton}
        />
      ) : (
        <>
          <DataTable
            caption="API clients"
            rows={clients.items}
            rowKey={(row) => row.id}
            columns={[
              {
                key: 'name',
                header: 'Name',
                cell: (row) => (
                  <Link
                    to={`/organizations/${organization.id}/api-clients/${row.id}`}
                    className="text-brand-700 font-medium hover:underline"
                  >
                    {row.name}
                  </Link>
                ),
              },
              {
                key: 'scopes',
                header: 'Scopes',
                cell: (row) => (row.scopes.length ? row.scopes.join(', ') : '—'),
              },
              {
                key: 'status',
                header: 'Status',
                cell: (row) =>
                  row.active ? <Badge tone="success">Active</Badge> : <Badge>Revoked</Badge>,
              },
              {
                key: 'quota',
                header: 'Monthly quota',
                cell: (row) => `${row.quota.month_used} / ${row.quota.month_limit}`,
              },
            ]}
          />
          <LoadMore
            hasMore={clients.hasNextPage}
            loading={clients.isFetchingNextPage}
            onLoadMore={() => void clients.fetchNextPage()}
          />
        </>
      )}
      <FormDialog
        open={creating}
        title="New API client"
        description="New clients have no request quota until an operator allocates one."
        formId="create-api-client"
        submitLabel="Create"
        pending={create.isPending}
        onClose={close}
      >
        <div className="space-y-3">
          <ApiClientForm
            formId="create-api-client"
            defaultValues={{ name: '', scopes: [] }}
            onSubmit={(values) =>
              create.mutate(values, {
                onSuccess: () => {
                  toast.success('API client created.');
                  close();
                },
              })
            }
          />
          <InlineError error={create.error} />
        </div>
      </FormDialog>
    </>
  );
};
