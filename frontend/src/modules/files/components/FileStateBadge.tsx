import { Badge, type BadgeTone } from '@/shared/components';
import type { FileState } from '../api/files.api';

const tones: Record<FileState, { tone: BadgeTone; label: string }> = {
  uploading: { tone: 'warning', label: 'Uploading' },
  transferring: { tone: 'warning', label: 'Verifying' },
  ready: { tone: 'success', label: 'Ready' },
  deleting: { tone: 'danger', label: 'Deleting' },
  deleted: { tone: 'neutral', label: 'Deleted' },
};

export const FileStateBadge = (props: { state: FileState }) => (
  <Badge tone={tones[props.state].tone}>{tones[props.state].label}</Badge>
);
