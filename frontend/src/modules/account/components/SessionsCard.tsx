import { useState } from 'react';
import { useClearLocalSession, useSignOut } from '@/modules/auth';
import { currentSession } from '@/services/auth/current-session';
import {
  Badge,
  Button,
  ConfirmDialog,
  DataTable,
  ErrorState,
  LoadMore,
  LoadingSkeleton,
  SectionCard,
  useToast,
} from '@/shared/components';
import { formatDateTime } from '@/shared/utils/format';
import { useRevokeSession, useSessionList } from '../hooks/useAccount';

export const SessionsCard = () => {
  const sessions = useSessionList();
  const revoke = useRevokeSession();
  const signOut = useSignOut();
  const clearLocalSession = useClearLocalSession();
  const toast = useToast();
  const [confirmAll, setConfirmAll] = useState(false);
  const thisSessionId = currentSession.get();

  return (
    <SectionCard
      title="Sessions"
      description="Devices and browsers that are signed in to your account."
      actions={
        <Button variant="secondary" size="sm" onClick={() => setConfirmAll(true)}>
          Sign out everywhere
        </Button>
      }
    >
      {sessions.isPending ? (
        <LoadingSkeleton rows={2} />
      ) : sessions.isError ? (
        <ErrorState error={sessions.error} onRetry={() => void sessions.refetch()} />
      ) : (
        <>
          <DataTable
            caption="Sessions"
            rows={sessions.items}
            rowKey={(row) => row.id}
            columns={[
              {
                key: 'created',
                header: 'Signed in',
                cell: (row) => (
                  <span className="flex items-center gap-2">
                    {formatDateTime(row.created_at)}
                    {row.id === thisSessionId && <Badge tone="brand">This browser</Badge>}
                  </span>
                ),
              },
              { key: 'seen', header: 'Last seen', cell: (row) => formatDateTime(row.last_seen_at) },
              { key: 'expires', header: 'Expires', cell: (row) => formatDateTime(row.expires_at) },
              {
                key: 'actions',
                header: 'Actions',
                className: 'text-right',
                cell: (row) => (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger-600"
                    loading={revoke.isPending && revoke.variables === row.id}
                    onClick={() =>
                      revoke.mutate(row.id, {
                        onSuccess: () => {
                          if (row.id === thisSessionId) clearLocalSession();
                          else toast.success('Session signed out.');
                        },
                      })
                    }
                  >
                    Sign out
                  </Button>
                ),
              },
            ]}
          />
          <LoadMore
            hasMore={sessions.hasNextPage}
            loading={sessions.isFetchingNextPage}
            onLoadMore={() => void sessions.fetchNextPage()}
          />
        </>
      )}
      <ConfirmDialog
        open={confirmAll}
        title="Sign out everywhere"
        description="Every session ends, including this one."
        confirmLabel="Sign out everywhere"
        pending={signOut.isPending}
        error={signOut.error}
        onClose={() => setConfirmAll(false)}
        onConfirm={() => signOut.mutate({ everywhere: true })}
      />
    </SectionCard>
  );
};
