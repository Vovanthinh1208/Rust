import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useCursorList } from '@/shared/hooks/useCursorList';
import { filesApi } from '../api/files.api';
import { uploadFile, type UploadStage } from '../services/upload-file';

export const fileKeys = {
  all: (organizationId: string) => ['files', organizationId] as const,
  list: (organizationId: string) => [...fileKeys.all(organizationId), 'list'] as const,
  search: (organizationId: string, q: string) =>
    [...fileKeys.all(organizationId), 'search', q] as const,
};

export const useFileList = (organizationId: string) =>
  useCursorList({
    queryKey: fileKeys.list(organizationId),
    fetchPage: (query, signal) => filesApi.list(organizationId, query, signal),
    limit: 50,
  });

export const useFileSearch = (organizationId: string, q: string) =>
  useQuery({
    queryKey: fileKeys.search(organizationId, q),
    queryFn: ({ signal }) => filesApi.search(organizationId, q, signal),
    enabled: q.length > 0,
  });

export const useUploadFile = (organizationId: string) => {
  const queryClient = useQueryClient();
  const [stage, setStage] = useState<UploadStage | null>(null);
  const mutation = useMutation({
    mutationFn: (file: File) => uploadFile({ organizationId, file, onStage: setStage }),
    onSettled: () => {
      setStage(null);
      void queryClient.invalidateQueries({ queryKey: fileKeys.all(organizationId) });
    },
  });
  return { ...mutation, stage };
};

export const useDeleteFile = (organizationId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (fileId: string) => filesApi.remove(organizationId, fileId),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: fileKeys.all(organizationId) }),
  });
};

/** Opens a short-lived download URL in a new tab. The URL is not stored. */
export const useDownloadFile = (organizationId: string) =>
  useMutation({
    mutationFn: async (fileId: string) => {
      const transfer = await filesApi.createDownloadUrl(organizationId, fileId);
      window.open(transfer.url, '_blank', 'noopener,noreferrer');
    },
  });
