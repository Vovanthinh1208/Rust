import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Link, useLocation } from 'react-router';
import { Button, InlineError, TextField } from '@/shared/components';
import { authApi } from '../api/auth.api';
import { AuthCard, CheckEmailNotice } from '../components/AuthCard';
import {
  readFragmentToken,
  resetPasswordSchema,
  type ResetPasswordValues,
} from '../schemas/auth.schemas';

/** Target of the reset mail link `PUBLIC_URL/reset-password#token=...`. */
export const ResetPasswordPage = () => {
  const location = useLocation();
  const token = readFragmentToken(location.hash);
  const reset = useMutation({ mutationFn: authApi.confirmPasswordReset });
  const form = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  });
  const footer = (
    <Link to="/login" className="text-brand-600 hover:underline">
      Go to sign in
    </Link>
  );

  if (!token) {
    return (
      <AuthCard title="Reset link is incomplete" footer={footer}>
        <p className="text-muted text-sm">
          Open the full link from the email, or{' '}
          <Link to="/forgot-password" className="text-brand-600 hover:underline">
            request a new one
          </Link>
          .
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Choose a new password"
      description="This signs out every existing session."
      footer={footer}
    >
      {reset.isSuccess ? (
        <CheckEmailNotice>
          Your password is changed. Sign in with the new password.
        </CheckEmailNotice>
      ) : (
        <form
          onSubmit={form.handleSubmit((values) =>
            reset.mutate({ token, new_password: values.newPassword }),
          )}
          noValidate
          className="space-y-4"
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
          <InlineError error={reset.error} />
          <Button type="submit" className="w-full" loading={reset.isPending}>
            Change password
          </Button>
        </form>
      )}
    </AuthCard>
  );
};
