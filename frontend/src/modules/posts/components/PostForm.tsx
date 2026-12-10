import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { AttachmentPicker } from '@/modules/files';
import { Button, InlineError, SelectField, TextAreaField, TextField } from '@/shared/components';
import {
  POST_BODY_MAX,
  POST_TITLE_MAX,
  postFormSchema,
  type PostFormValues,
} from '../schemas/post.schemas';

export const PostForm = (props: {
  organizationId: string;
  defaultValues: PostFormValues;
  submitLabel: string;
  pending: boolean;
  error: unknown;
  onSubmit: (values: PostFormValues) => void;
  onCancel: () => void;
}) => {
  const form = useForm<PostFormValues>({
    resolver: zodResolver(postFormSchema),
    defaultValues: props.defaultValues,
  });
  const errors = form.formState.errors;
  return (
    <form onSubmit={form.handleSubmit(props.onSubmit)} noValidate className="space-y-5">
      <TextField
        label="Title"
        maxLength={POST_TITLE_MAX}
        error={errors.title?.message}
        {...form.register('title')}
      />
      <TextAreaField
        label="Text"
        rows={10}
        hint={`Plain text, up to ${POST_BODY_MAX} characters.`}
        error={errors.body?.message}
        {...form.register('body')}
      />
      <SelectField
        label="Visibility"
        hint="Drafts are visible to you and the organization owner."
        options={[
          { value: 'published', label: 'Published: all members can read it' },
          { value: 'draft', label: 'Draft' },
        ]}
        {...form.register('state')}
      />
      <Controller
        control={form.control}
        name="attachmentIds"
        render={({ field, fieldState }) => (
          <div>
            <AttachmentPicker
              organizationId={props.organizationId}
              selectedIds={field.value}
              onChange={field.onChange}
            />
            {fieldState.error && (
              <p className="text-danger-600 mt-1 text-xs">{fieldState.error.message}</p>
            )}
          </div>
        )}
      />
      <InlineError error={props.error} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={props.onCancel} disabled={props.pending}>
          Cancel
        </Button>
        <Button type="submit" loading={props.pending}>
          {props.submitLabel}
        </Button>
      </div>
    </form>
  );
};
