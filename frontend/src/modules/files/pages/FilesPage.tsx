import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useCurrentOrganization } from '@/modules/organizations';
import {
  Button,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  FilterBar,
  LoadMore,
  LoadingSkeleton,
  PageHeader,
  SearchInput,
  useToast,
} from '@/shared/components';
import { useDebouncedValue } from '@/shared/hooks/useDebouncedValue';
import { formatBytes, formatDateTime } from '@/shared/utils/format';
import type { FileRecord } from '../api/files.api';
import { FileDownloadButton } from '../components/FileDownloadButton';
import { FileStateBadge } from '../components/FileStateBadge';
import { FileUploadButton } from '../components/FileUploadButton';
import { useDeleteFile, useFileList, useFileSearch } from '../hooks/useFiles';

export const FilesPage = () => {
  const { organization, permissions } = useCurrentOrganization();
  const [search, setSearch] = useState('');
  const query = useDebouncedValue(search.trim());
  const list = useFileList(organization.id);
  const searchResult = useFileSearch(organization.id, query);
  const remove = useDeleteFile(organization.id);
  const toast = useToast();
  const [pendingDelete, setPendingDelete] = useState<FileRecord | null>(null);

  const searching = query.length > 0;
  const rows = searching ? (searchResult.data?.items ?? []) : list.items;
  const pending = searching ? searchResult.isPending : list.isPending;
  const error = searching ? searchResult.error : list.error;

  return (
    <>
      <PageHeader
        title="Files"
        description="Originals stay unchanged in private storage. Downloads use short-lived links."
        actions={<FileUploadButton organizationId={organization.id} />}
      />
      <FilterBar>
        <SearchInput
          label="Search files by name"
          placeholder="Search by filename…"
          value={search}
          onChange={setSearch}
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
        <EmptyState
          title={searching ? 'No files match' : 'No files yet'}
          description={searching ? undefined : 'Upload a file to share it with this organization.'}
        />
      ) : (
        <>
          <DataTable
            caption="Files"
            rows={rows}
            rowKey={(row) => row.id}
            columns={[
              {
                key: 'name',
                header: 'Name',
                cell: (row) => <span className="font-medium break-all">{row.filename}</span>,
              },
              {
                key: 'size',
                header: 'Size',
                cell: (row) => formatBytes(row.byte_size),
                className: 'whitespace-nowrap',
              },
              {
                key: 'state',
                header: 'State',
                cell: (row) => <FileStateBadge state={row.state} />,
              },
              {
                key: 'created',
                header: 'Created',
                cell: (row) => formatDateTime(row.created_at),
                className: 'whitespace-nowrap',
              },
              {
                key: 'actions',
                header: 'Actions',
                className: 'text-right',
                cell: (row) => (
                  <div className="flex justify-end gap-1">
                    {row.state === 'ready' && (
                      <FileDownloadButton organizationId={organization.id} fileId={row.id} />
                    )}
                    {permissions.canDeleteFile(row.uploader_id) &&
                      row.state !== 'deleted' &&
                      row.state !== 'deleting' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-danger-600"
                          onClick={() => setPendingDelete(row)}
                          aria-label={`Delete ${row.filename}`}
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </Button>
                      )}
                  </div>
                ),
              },
            ]}
          />
          {!searching && (
            <LoadMore
              hasMore={list.hasNextPage}
              loading={list.isFetchingNextPage}
              onLoadMore={() => void list.fetchNextPage()}
            />
          )}
        </>
      )}
      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete file"
        description={`Delete ${pendingDelete?.filename ?? 'this file'}? Posts that attach it no longer list it.`}
        pending={remove.isPending}
        error={remove.error}
        onClose={() => {
          remove.reset();
          setPendingDelete(null);
        }}
        onConfirm={() => {
          if (!pendingDelete) return;
          remove.mutate(pendingDelete.id, {
            onSuccess: () => {
              toast.success('File deleted.');
              setPendingDelete(null);
            },
          });
        }}
      />
    </>
  );
};
