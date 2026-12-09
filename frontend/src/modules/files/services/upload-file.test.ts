import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse } from '../../../../tests/helpers/render';
import { uploadFile } from './upload-file';

afterEach(() => vi.unstubAllGlobals());

const reserved = { id: 'f1', state: 'uploading' };
const transfer = {
  url: 'http://storage.local/kit-files/f1?X-Amz-Signature=s',
  method: 'PUT',
  headers: [
    { name: 'content-type', value: 'text/plain' },
    { name: 'content-length', value: '5' },
  ],
  expires_at: '2026-12-09T09:00:00Z',
};

describe('uploadFile', () => {
  it('reserves, uploads to storage without credentials, and completes', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(201, reserved))
      .mockResolvedValueOnce(jsonResponse(200, transfer))
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(jsonResponse(200, { ...reserved, state: 'ready' }));
    vi.stubGlobal('fetch', fetchMock);
    const stages: string[] = [];

    const file = new File(['hello'], 'note.txt', { type: 'text/plain' });
    const result = await uploadFile({
      organizationId: 'o1',
      file,
      onStage: (stage) => stages.push(stage),
    });

    expect(result.state).toBe('ready');
    expect(stages).toEqual(['reserving', 'uploading', 'verifying']);
    const calls = fetchMock.mock.calls;
    expect(calls[0]![0]).toBe('/api/v1/organizations/o1/files');
    expect(JSON.parse(String(calls[0]![1]?.body))).toEqual({
      filename: 'note.txt',
      byte_size: 5,
      media_type: 'text/plain',
    });
    expect(calls[1]![0]).toBe('/api/v1/organizations/o1/files/f1/upload-url');
    expect(calls[2]![0]).toBe(transfer.url);
    expect(calls[2]![1]?.credentials).toBe('omit');
    const storageHeaders = new Headers(calls[2]![1]?.headers);
    expect(storageHeaders.get('content-type')).toBe('text/plain');
    expect(storageHeaders.has('content-length')).toBe(false);
    expect(calls[3]![0]).toBe('/api/v1/organizations/o1/files/f1/complete-upload');
  });

  it('stops when storage rejects the upload', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(jsonResponse(201, reserved))
        .mockResolvedValueOnce(jsonResponse(200, transfer))
        .mockResolvedValueOnce(new Response(null, { status: 403 })),
    );
    await expect(
      uploadFile({ organizationId: 'o1', file: new File(['x'], 'x.txt') }),
    ).rejects.toMatchObject({ code: 'storage_rejected', status: 403 });
  });
});
