import { useQueries } from '@tanstack/react-query';
import { Paperclip } from 'lucide-react';
import { formatBytes } from '@/shared/utils/format';
import { filesApi } from '../api/files.api';
import { fileKeys } from '../hooks/useFiles';
import { FileDownloadButton } from './FileDownloadButton';

/** Lists a post's attachments by ID with names and download buttons. */
export const AttachmentList = (props: { organizationId: string; fileIds: string[] }) => {
  const files = useQueries({
    queries: props.fileIds.map((fileId) => ({
      queryKey: [...fileKeys.all(props.organizationId), 'detail', fileId],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        filesApi.get(props.organizationId, fileId, signal),
    })),
  });
  if (props.fileIds.length === 0) return null;
  return (
    <ul className="divide-border border-border divide-y rounded-lg border">
      {files.map((file, index) => (
        <li key={props.fileIds[index]} className="flex items-center gap-2 px-3 py-2 text-sm">
          <Paperclip className="text-muted size-4" aria-hidden />
          {file.data ? (
            <>
              <span className="truncate">{file.data.filename}</span>
              <span className="text-muted text-xs">{formatBytes(file.data.byte_size)}</span>
              <span className="ml-auto">
                {file.data.state === 'ready' && (
                  <FileDownloadButton organizationId={props.organizationId} fileId={file.data.id} />
                )}
              </span>
            </>
          ) : (
            <span className="text-muted">{file.isError ? 'File unavailable' : 'Loading…'}</span>
          )}
        </li>
      ))}
    </ul>
  );
};
