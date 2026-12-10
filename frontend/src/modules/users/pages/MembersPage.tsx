import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import {
  AddMemberDialog,
  RemoveMemberButton,
  useCurrentOrganization,
} from '@/modules/organizations';
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  FilterBar,
  LoadMore,
  LoadingSkeleton,
  PageHeader,
  PageNavigator,
  SearchInput,
} from '@/shared/components';
import { useDebouncedValue } from '@/shared/hooks/useDebouncedValue';
import { formatDateTime } from '@/shared/utils/format';
import type { Profile } from '../api/users.api';
import { useUserList, useUserSearch } from '../hooks/useUsers';

export const MembersPage = () => {
  const { organization, account, permissions } = useCurrentOrganization();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const query = useDebouncedValue(search.trim());
  const list = useUserList(organization.id);
  const searchResult = useUserSearch(organization.id, query, page);

  const searching = query.length > 0;
  const rows: Profile[] = searching ? (searchResult.data?.items ?? []) : list.items;
  const pending = searching ? searchResult.isPending : list.isPending;
  const error = searching ? searchResult.error : list.error;

  return (
    <>
      <PageHeader
        title="Members"
        description="Members with a profile. Members appear here after they save a profile."
        actions={
          permissions.canManageMembers && (
            <Button variant="secondary" onClick={() => setAdding(true)}>
              <UserPlus className="size-4" aria-hidden /> Add member
            </Button>
          )
        }
      />
      <FilterBar>
        <SearchInput
          label="Search members"
          placeholder="Search by name or bio…"
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
      </FilterBar>
      {pending ? (
        <LoadingSkeleton />
      ) : error ? (
        <ErrorState
          error={error}
          onRetry={() => void (searching ? searchResult.refetch() : list.refetch())}
        />
      ) : rows.length === 0 ? (
        <EmptyState title={searching ? 'No members match' : 'No member profiles yet'} />
      ) : (
        <>
          <DataTable
            caption="Members"
            rows={rows}
            rowKey={(row) => row.account_id}
            columns={[
              {
                key: 'name',
                header: 'Name',
                cell: (row) => (
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{row.display_name}</span>
                    {row.account_id === organization.owner_id && <Badge tone="brand">Owner</Badge>}
                    {row.account_id === account.id && <Badge>You</Badge>}
                  </div>
                ),
              },
              {
                key: 'bio',
                header: 'Bio',
                cell: (row) => <span className="text-muted line-clamp-2">{row.bio || '—'}</span>,
              },
              {
                key: 'joined',
                header: 'Profile created',
                cell: (row) => formatDateTime(row.created_at),
                className: 'whitespace-nowrap',
              },
              ...(permissions.canManageMembers
                ? [
                    {
                      key: 'actions',
                      header: 'Actions',
                      className: 'text-right',
                      cell: (row: Profile) =>
                        row.account_id !== organization.owner_id && (
                          <RemoveMemberButton
                            organizationId={organization.id}
                            accountId={row.account_id}
                            displayName={row.display_name}
                          />
                        ),
                    },
                  ]
                : []),
            ]}
          />
          {searching && searchResult.data ? (
            <PageNavigator
              page={page}
              hasNextPage={searchResult.data.has_next_page}
              totalInWindow={searchResult.data.total_in_window}
              onPageChange={setPage}
            />
          ) : (
            <LoadMore
              hasMore={list.hasNextPage}
              loading={list.isFetchingNextPage}
              onLoadMore={() => void list.fetchNextPage()}
            />
          )}
        </>
      )}
      <AddMemberDialog
        organizationId={organization.id}
        open={adding}
        onClose={() => setAdding(false)}
      />
    </>
  );
};
