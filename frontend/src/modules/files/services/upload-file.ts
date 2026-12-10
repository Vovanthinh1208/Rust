import { uploadToPresignedUrl } from '@/services/storage/presigned-transfer';
import { filesApi, type FileRecord } from '../api/files.api';

export type UploadStage = 'reserving' | 'uploading' | 'verifying';

/**
 * Uploads one file with the API's presigned flow:
 * reserve metadata → get a PUT URL → send bytes to storage → ask the API to verify.
 * The API never receives the bytes. A reservation that is never completed expires on the server.
 */
export const uploadFile = async (options: {
  organizationId: string;
  file: File;
  onStage?: (stage: UploadStage) => void;
  signal?: AbortSignal;
}): Promise<FileRecord> => {
  options.onStage?.('reserving');
  const reserved = await filesApi.reserve(options.organizationId, {
    filename: options.file.name,
    byte_size: options.file.size,
    media_type: options.file.type || null,
  });
  options.onStage?.('uploading');
  const transfer = await filesApi.createUploadUrl(options.organizationId, reserved.id);
  await uploadToPresignedUrl({ transfer, file: options.file, signal: options.signal });
  options.onStage?.('verifying');
  return filesApi.completeUpload(options.organizationId, reserved.id);
};
