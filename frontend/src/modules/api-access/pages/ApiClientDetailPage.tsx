import { KeyRound, Pencil } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useCurrentOrganization } from '@/modules/organizations';
import {
  Badge,
  Button,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  FormDialog,
  InlineError,
  LoadMore,
  LoadingSkeleton,
  PageHeader,
  SectionCard,
  useToast,
} from '@/shared/components';
import { formatDateTime } from '@/shared/utils/format';
import type { ApiKey } from '../api/api-access.api';
import { ApiClientForm } from '../components/ApiClientForm';
import { IssueKeyDialog } from '../components/IssueKeyDialog';
import { QuotaSummary } from '../components/QuotaSummary';
import {
  useApiClient,
  useApiClientMutations,
  useApiKeyList,
  useApiKeyMutations,
} from '../hooks/useApiAccess';

const keyStatus = (key: ApiKey) => {
  if (key.revoked_at) return <Badge>Revoked</Badge>;
  if (new Date(key.expires_at) <= new Date()) return <Badge tone="warning">Expired</Badge>;
  return <Badge tone="success">Active</Badge>;
};

export const ApiClientDetailPage = () => {
  const { clientId = '' } = useParams();
  const { organization } = useCurrentOrganization();
  const client = useApiClient(organization.id, clientId);
  const keys = useApiKeyList(organization.id, clientId);
  const clientMutations = useApiClientMutations(organization.id);
  const keyMutations = useApiKeyMutations(organization.id, clientId);
  const toast = useToast();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [revokingClient, setRevokingClient] = useState(false);
  const [revokingKey, setRevokingKey] = useState<ApiKey | null>(null);
  const listPath = `/organizations/${organization.id}/api-clients`;

  if (client.isPending) return <LoadingSkeleton rows={6} />;
  if (client.isError)
    return <ErrorState error={client.error} onRetry={() => void client.refetch()} />;
  const data = client.data;

  return (
    <>
      <PageHeader
        title={data.name}
        breadcrumb={[{ label: 'API clients', to: listPath }, { label: data.name }]}
        actions={
          data.active && (
            <>
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Pencil className="size-4" aria-hidden /> Edit
              </Button>
              <Button variant="danger" onClick={() => setRevokingClient(true)}>
                Revoke client
              </Button>
            </>
          )
        }
      />
      <div className="space-y-6">
        <SectionCard
          title="Client"
          description={data.active ? 'Active' : 'Revoked: its keys no longer work.'}
        >
          <dl className="mb-5 grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted">Client ID</dt>
              <dd className="mt-1 font-mono text-xs break-all">{data.id}</dd>
            </div>
            <div>
              <dt className="text-muted">Scopes</dt>
              <dd className="mt-1">{data.scopes.length ? data.scopes.join(', ') : 'None'}</dd>
            </div>
          </dl>
          <QuotaSummary quota={data.quota} />
        </SectionCard>

        <SectionCard
          title="Keys"
          description="Keys expire. Rotation keeps the client's usage counters."
          actions={
            data.active && (
              <Button size="sm" onClick={() => setIssuing(true)}>
                <KeyRound className="size-4" aria-hidden /> Issue key
              </Button>
            )
          }
        >
          {keys.isPending ? (
            <LoadingSkeleton rows={2} />
          ) : keys.isError ? (
            <ErrorState error={keys.error} onRetry={() => void keys.refetch()} />
          ) : keys.items.length === 0 ? (
            <EmptyState title="No keys" />
          ) : (
            <>
              <DataTable
                caption="API keys"
                rows={keys.items}
                rowKey={(row) => row.id}
                columns={[
                  { key: 'name', header: 'Name', cell: (row) => row.name },
                  { key: 'status', header: 'Status', cell: keyStatus },
                  {
                    key: 'created',
                    header: 'Created',
                    cell: (row) => formatDateTime(row.created_at),
                  },
                  {
                    key: 'expires',
                    header: 'Expires',
                    cell: (row) => formatDateTime(row.expires_at),
                  },
                  {
                    key: 'actions',
                    header: 'Actions',
                    className: 'text-right',
                    cell: (row) =>
                      !row.revoked_at && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-danger-600"
                          onClick={() => setRevokingKey(row)}
                        >
                          Revoke
                        </Button>
                      ),
                  },
                ]}
              />
              <LoadMore
                hasMore={keys.hasNextPage}
                loading={keys.isFetchingNextPage}
                onLoadMore={() => void keys.fetchNextPage()}
              />
            </>
          )}
        </SectionCard>
      </div>

      <FormDialog
        open={editing}
        title="Edit API client"
        formId="edit-api-client"
        submitLabel="Save"
        pending={clientMutations.update.isPending}
        onClose={() => {
          clientMutations.update.reset();
          setEditing(false);
        }}
      >
        <div className="space-y-3">
          <ApiClientForm
            formId="edit-api-client"
            defaultValues={{ name: data.name, scopes: data.scopes }}
            onSubmit={(values) =>
              clientMutations.update.mutate(
                { clientId: data.id, ...values },
                {
                  onSuccess: () => {
                    toast.success('API client saved.');
                    setEditing(false);
                  },
                },
              )
            }
          />
          <InlineError error={clientMutations.update.error} />
        </div>
      </FormDialog>
      <IssueKeyDialog
        organizationId={organization.id}
        clientId={data.id}
        open={issuing}
        onClose={() => setIssuing(false)}
      />
      <ConfirmDialog
        open={revokingClient}
        title="Revoke API client"
        description="Every key of this client stops working immediately."
        confirmLabel="Revoke"
        pending={clientMutations.revoke.isPending}
        error={clientMutations.revoke.error}
        onClose={() => {
          clientMutations.revoke.reset();
          setRevokingClient(false);
        }}
        onConfirm={() =>
          clientMutations.revoke.mutate(data.id, {
            onSuccess: () => {
              toast.success('API client revoked.');
              void navigate(listPath);
            },
          })
        }
      />
      <ConfirmDialog
        open={revokingKey !== null}
        title="Revoke API key"
        description={`Revoke the key "${revokingKey?.name ?? ''}"? Applications that use it stop working.`}
        confirmLabel="Revoke"
        pending={keyMutations.revoke.isPending}
        error={keyMutations.revoke.error}
        onClose={() => {
          keyMutations.revoke.reset();
          setRevokingKey(null);
        }}
        onConfirm={() => {
          if (!revokingKey) return;
          keyMutations.revoke.mutate(revokingKey.id, {
            onSuccess: () => {
              toast.success('API key revoked.');
              setRevokingKey(null);
            },
          });
        }}
      />
    </>
  );
};
