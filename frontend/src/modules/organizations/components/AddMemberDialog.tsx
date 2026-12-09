import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { FormDialog, InlineError, TextField, useToast } from '@/shared/components';
import { useMemberMutations } from '../hooks/useOrganizations';
import { memberFormSchema, type MemberFormValues } from '../schemas/organization.schemas';

/**
 * Adds an existing account by its account ID. The API has no invitation or email lookup,
 * so the new member shares their ID (shown on their Account page).
 */
export const AddMemberDialog = (props: {
  organizationId: string;
  open: boolean;
  onClose: () => void;
}) => {
  const { add } = useMemberMutations(props.organizationId);
  const toast = useToast();
  const form = useForm<MemberFormValues>({
    resolver: zodResolver(memberFormSchema),
    defaultValues: { accountId: '' },
  });
  const close = () => {
    add.reset();
    form.reset();
    props.onClose();
  };
  return (
    <FormDialog
      open={props.open}
      title="Add member"
      description="Enter the account ID of an existing, verified account. Owners need a recent sign-in."
      formId="add-member"
      submitLabel="Add member"
      pending={add.isPending}
      onClose={close}
    >
      <form
        id="add-member"
        noValidate
        className="space-y-3"
        onSubmit={form.handleSubmit((values) =>
          add.mutate(values.accountId, {
            onSuccess: () => {
              toast.success('Member added.');
              close();
            },
          }),
        )}
      >
        <TextField
          label="Account ID"
          placeholder="0190…"
          autoFocus
          error={form.formState.errors.accountId?.message}
          {...form.register('accountId')}
        />
        <InlineError error={add.error} />
      </form>
    </FormDialog>
  );
};
