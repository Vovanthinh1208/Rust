import type { Schemas } from '@/services/api';
import { ApiError } from '@/services/api';

/**
 * Uploads file bytes straight to object storage with a presigned URL from the API.
 * The URL is a bearer credential: do not log or store it, and send no API credentials with it.
 * @throws {ApiError} When storage rejects the upload or cannot be reached.
 */
export const uploadToPresignedUrl = async (options: {
  transfer: Schemas['PresignedTransferOutput'];
  file: Blob;
  signal?: AbortSignal;
}) => {
  const headers = new Headers();
  for (const header of options.transfer.headers) {
    // The browser sets Content-Length from the Blob; it is a forbidden request header.
    if (header.name.toLowerCase() === 'content-length') continue;
    headers.set(header.name, header.value);
  }
  let response: Response;
  try {
    response = await fetch(options.transfer.url, {
      method: options.transfer.method,
      headers,
      body: options.file,
      credentials: 'omit',
      signal: options.signal,
    });
  } catch {
    throw new ApiError({
      status: 0,
      code: 'storage_unreachable',
      message: 'The file storage cannot be reached. Check the storage CORS settings and network.',
    });
  }
  if (!response.ok) {
    throw new ApiError({
      status: response.status,
      code: 'storage_rejected',
      message: `The file storage rejected the upload (HTTP ${response.status}).`,
    });
  }
};
