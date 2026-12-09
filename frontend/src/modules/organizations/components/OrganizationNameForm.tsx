import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { TextField } from '@/shared/components';
import {
  organizationFormSchema,
  type OrganizationFormValues,
} from '../schemas/organization.schemas';

/** Name form used by "create" and "rename". The caller renders the submit button via `formId`. */
export const OrganizationNameForm = (props: {
  formId: string;
  defaultName?: string;
  onSubmit: (values: OrganizationFormValues) => void;
}) => {
  const form = useForm<OrganizationFormValues>({
    resolver: zodResolver(organizationFormSchema),
    defaultValues: { name: props.defaultName ?? '' },
  });
  return (
    <form id={props.formId} onSubmit={form.handleSubmit(props.onSubmit)} noValidate>
      <TextField
        label="Organization name"
        autoFocus
        error={form.formState.errors.name?.message}
        {...form.register('name')}
      />
    </form>
  );
};
