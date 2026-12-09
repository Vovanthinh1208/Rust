import { Upload } from 'lucide-react';
import { useRef } from 'react';
import { describeError } from '@/services/api';
import { Button, useToast } from '@/shared/components';
import { useUploadFile } from '../hooks/useFiles';
import type { UploadStage } from '../services/upload-file';

const stageLabel: Record<UploadStage, string> = {
  reserving: 'Reserving…',
  uploading: 'Uploading…',
  verifying: 'Verifying…',
};

export const FileUploadButton = (props: { organizationId: string }) => {
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadFile(props.organizationId);
  const toast = useToast();

  return (
    <>
      <input
        ref={input}
        type="file"
        className="sr-only"
        aria-label="Choose a file to upload"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          upload.mutate(file, {
            onSuccess: (record) => toast.success(`${record.filename} uploaded.`),
            onError: (error) => toast.error(describeError(error)),
          });
        }}
      />
      <Button onClick={() => input.current?.click()} loading={upload.isPending}>
        {!upload.isPending && <Upload className="size-4" aria-hidden />}
        {upload.stage ? stageLabel[upload.stage] : 'Upload file'}
      </Button>
    </>
  );
};
