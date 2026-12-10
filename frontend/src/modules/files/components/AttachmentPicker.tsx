import { ErrorState, LoadingSkeleton } from '@/shared/components';
import { formatBytes } from '@/shared/utils/format';
import { useFileList } from '../hooks/useFiles';

export const MAX_POST_ATTACHMENTS = 10;

/** Checkbox list of the organization's ready files, for post attachments (at most ten). */
export const AttachmentPicker = (props: {
  organizationId: string;
  selectedIds: string[];
  onChange: (ids: string[]) => void;
}) => {
  const files = useFileList(props.organizationId);
  const readyFiles = files.items.filter((file) => file.state === 'ready');
  const toggle = (id: string, checked: boolean) =>
    props.onChange(
      checked
        ? [...props.selectedIds, id]
        : props.selectedIds.filter((selected) => selected !== id),
    );

  return (
    <fieldset className="space-y-2">
      <legend className="text-ink text-sm font-medium">
        Attachments ({props.selectedIds.length}/{MAX_POST_ATTACHMENTS})
      </legend>
      {files.isPending ? (
        <LoadingSkeleton rows={2} />
      ) : files.isError ? (
        <ErrorState error={files.error} title="Could not load files" />
      ) : readyFiles.length === 0 ? (
        <p className="text-muted text-sm">No ready files. Upload files on the Files tab first.</p>
      ) : (
        <ul className="border-border max-h-48 space-y-1 overflow-y-auto rounded-lg border p-2">
          {readyFiles.map((file) => {
            const checked = props.selectedIds.includes(file.id);
            return (
              <li key={file.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!checked && props.selectedIds.length >= MAX_POST_ATTACHMENTS}
                    onChange={(event) => toggle(file.id, event.target.checked)}
                  />
                  <span className="truncate">{file.filename}</span>
                  <span className="text-muted ml-auto text-xs">{formatBytes(file.byte_size)}</span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
};
