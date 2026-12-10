import {
  apiRequest,
  endpoints,
  type CursorPage,
  type CursorPageQuery,
  type Schemas,
} from '@/services/api';

export type FileRecord = Schemas['FileOutput'];
export type FileState = Schemas['FileState'];
export type PresignedTransfer = Schemas['PresignedTransferOutput'];

export const filesApi = {
  list: (organizationId: string, query: CursorPageQuery, signal?: AbortSignal) =>
    apiRequest<CursorPage<FileRecord>>(endpoints.files.root(organizationId), { query, signal }),
  /** Filename search returns one bounded page (no cursor). Needs the search integration. */
  search: (organizationId: string, q: string, signal?: AbortSignal) =>
    apiRequest<Schemas['FileSearchOutput']>(endpoints.files.search(organizationId), {
      query: { q },
      signal,
    }),
  get: (organizationId: string, fileId: string, signal?: AbortSignal) =>
    apiRequest<FileRecord>(endpoints.files.one(organizationId, fileId), { signal }),
  reserve: (
    organizationId: string,
    input: { filename: string; byte_size: number; media_type: string | null },
  ) =>
    apiRequest<FileRecord>(endpoints.files.root(organizationId), { method: 'POST', body: input }),
  createUploadUrl: (organizationId: string, fileId: string) =>
    apiRequest<PresignedTransfer>(endpoints.files.uploadUrl(organizationId, fileId), {
      method: 'POST',
    }),
  completeUpload: (organizationId: string, fileId: string) =>
    apiRequest<FileRecord>(endpoints.files.completeUpload(organizationId, fileId), {
      method: 'POST',
    }),
  createDownloadUrl: (organizationId: string, fileId: string) =>
    apiRequest<PresignedTransfer>(endpoints.files.downloadUrl(organizationId, fileId), {
      method: 'POST',
      body: { method: 'GET' },
    }),
  remove: (organizationId: string, fileId: string) =>
    apiRequest<void>(endpoints.files.one(organizationId, fileId), { method: 'DELETE' }),
};
