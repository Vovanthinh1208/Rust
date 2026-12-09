import { Download } from 'lucide-react';
import { describeError } from '@/services/api';
import { Button, useToast } from '@/shared/components';
import { useDownloadFile } from '../hooks/useFiles';

export const FileDownloadButton = (props: {
  organizationId: string;
  fileId: string;
  label?: string;
}) => {
  const download = useDownloadFile(props.organizationId);
  const toast = useToast();
  return (
    <Button
      variant="ghost"
      size="sm"
      loading={download.isPending}
      onClick={() =>
        download.mutate(props.fileId, { onError: (error) => toast.error(describeError(error)) })
      }
    >
      {!download.isPending && <Download className="size-4" aria-hidden />}
      {props.label ?? 'Download'}
    </Button>
  );
};
