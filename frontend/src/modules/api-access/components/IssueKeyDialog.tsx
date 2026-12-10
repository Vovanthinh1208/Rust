import { zodResolver } from '@hookform/resolvers/zod';
import { Copy } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button, Dialog, FormDialog, InlineError, TextField } from '@/shared/components';
import type { IssuedApiKey } from '../api/api-access.api';
import { useApiKeyMutations } from '../hooks/useApiAccess';
import {
  issueKeyFormSchema,
  type IssueKeyFormInput,
  type IssueKeyFormValues,
} from '../schemas/api-access.schemas';

/**
 * Issues a key and shows its credential once. The server keeps only a hash, so the
 * credential lives only in this component's state and disappears when the dialog closes.
 */
export const IssueKeyDialog = (props: {
  organizationId: string;
  clientId: string;
  open: boolean;
  onClose: () => void;
}) => {
  const { issue } = useApiKeyMutations(props.organizationId, props.clientId);
  const [issued, setIssued] = useState<IssuedApiKey | null>(null);
  const [copied, setCopied] = useState(false);
  const form = useForm<IssueKeyFormInput, unknown, IssueKeyFormValues>({
    resolver: zodResolver(issueKeyFormSchema),
    defaultValues: { name: '', expiresInDays: '90' },
  });
  const close = () => {
    issue.reset();
    form.reset();
    setIssued(null);
    setCopied(false);
    props.onClose();
  };

  if (issued) {
    return (
      <Dialog
        open={props.open}
        title="Copy the API key now"
        description="This is the only time the key is shown."
        onClose={close}
        footer={<Button onClick={close}>Done</Button>}
      >
        <div className="space-y-3">
          <code className="block rounded-lg bg-slate-900 p-3 text-xs break-all text-slate-100">
            {issued.credential}
          </code>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              void navigator.clipboard.writeText(issued.credential).then(() => setCopied(true))
            }
          >
            <Copy className="size-4" aria-hidden /> {copied ? 'Copied' : 'Copy key'}
          </Button>
          <p className="text-muted text-xs">
            Send it as <code>Authorization: Bearer &lt;key&gt;</code> to the external API routes
            only.
          </p>
        </div>
      </Dialog>
    );
  }

  return (
    <FormDialog
      open={props.open}
      title="Issue API key"
      formId="issue-api-key"
      submitLabel="Issue key"
      pending={issue.isPending}
      onClose={close}
    >
      <form
        id="issue-api-key"
        noValidate
        className="space-y-4"
        onSubmit={form.handleSubmit((values) =>
          issue.mutate(
            { name: values.name, expires_in_days: values.expiresInDays },
            { onSuccess: setIssued },
          ),
        )}
      >
        <TextField
          label="Key name"
          autoFocus
          error={form.formState.errors.name?.message}
          {...form.register('name')}
        />
        <TextField
          label="Expires in (days)"
          type="number"
          min={1}
          max={365}
          error={form.formState.errors.expiresInDays?.message}
          {...form.register('expiresInDays')}
        />
        <InlineError error={issue.error} />
      </form>
    </FormDialog>
  );
};
