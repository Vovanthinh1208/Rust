import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Button, InlineError, TextField } from '@/shared/components';
import { emailOnlySchema, type EmailOnlyValues } from '../schemas/auth.schemas';
import { CheckEmailNotice } from './AuthCard';

/**
 * Form for requests that send mail: verification resend and password reset.
 * The API answers 202 whether or not the account exists, so the notice is the same.
 */
export const EmailRequestForm = (props: {
  submitLabel: string;
  sentMessage: string;
  request: (email: string) => Promise<unknown>;
}) => {
  const mutation = useMutation({ mutationFn: props.request });
  const form = useForm<EmailOnlyValues>({
    resolver: zodResolver(emailOnlySchema),
    defaultValues: { email: '' },
  });

  if (mutation.isSuccess) return <CheckEmailNotice>{props.sentMessage}</CheckEmailNotice>;

  return (
    <form
      onSubmit={form.handleSubmit((values) => mutation.mutate(values.email))}
      noValidate
      className="space-y-4"
    >
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        error={form.formState.errors.email?.message}
        {...form.register('email')}
      />
      <InlineError error={mutation.error} />
      <Button type="submit" className="w-full" loading={mutation.isPending}>
        {props.submitLabel}
      </Button>
    </form>
  );
};
