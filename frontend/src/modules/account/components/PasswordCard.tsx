import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import type { Account } from '@/modules/auth';
import { Button, InlineError, SectionCard, TextField } from '@/shared/components';
import { accountApi } from '../api/account.api';
import {
  changePasswordSchema,
  initialPasswordSchema,
  type ChangePasswordValues,
  type InitialPasswordValues,
} from '../schemas/account.schemas';
import { SignInAgainNotice } from './SignInAgainNotice';

const ChangePasswordForm = () => {
  const change = useMutation({ mutationFn: accountApi.changePassword });
  const form = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });
  if (change.isSuccess)
    return (
      <SignInAgainNotice message="Your password is changed and every session is signed out." />
    );
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={form.handleSubmit((values) =>
        change.mutate({
          current_password: values.currentPassword,
          new_password: values.newPassword,
        }),
      )}
    >
      <TextField
        label="Current password"
        type="password"
        autoComplete="current-password"
        error={form.formState.errors.currentPassword?.message}
        {...form.register('currentPassword')}
      />
      <TextField
        label="New password"
        type="password"
        autoComplete="new-password"
        hint="At least 15 characters."
        error={form.formState.errors.newPassword?.message}
        {...form.register('newPassword')}
      />
      <TextField
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        error={form.formState.errors.confirmPassword?.message}
        {...form.register('confirmPassword')}
      />
      <InlineError error={change.error} />
      <div className="flex justify-end">
        <Button type="submit" loading={change.isPending}>
          Change password
        </Button>
      </div>
    </form>
  );
};

const InitialPasswordForm = () => {
  const set = useMutation({ mutationFn: accountApi.setInitialPassword });
  const form = useForm<InitialPasswordValues>({
    resolver: zodResolver(initialPasswordSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  });
  if (set.isSuccess)
    return <SignInAgainNotice message="Your password is set and every session is signed out." />;
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={form.handleSubmit((values) => set.mutate({ new_password: values.newPassword }))}
    >
      <TextField
        label="New password"
        type="password"
        autoComplete="new-password"
        error={form.formState.errors.newPassword?.message}
        {...form.register('newPassword')}
      />
      <TextField
        label="Confirm password"
        type="password"
        autoComplete="new-password"
        error={form.formState.errors.confirmPassword?.message}
        {...form.register('confirmPassword')}
      />
      <InlineError error={set.error} />
      <div className="flex justify-end">
        <Button type="submit" loading={set.isPending}>
          Set password
        </Button>
      </div>
    </form>
  );
};

export const PasswordCard = (props: { account: Account }) => (
  <SectionCard
    title="Password"
    description={
      props.account.has_password
        ? 'Changing the password signs out every session. It needs a sign-in within the last 5 minutes.'
        : 'Your account signs in only through an identity provider. Add a password to enable password sign-in.'
    }
  >
    {props.account.has_password ? <ChangePasswordForm /> : <InitialPasswordForm />}
  </SectionCard>
);
