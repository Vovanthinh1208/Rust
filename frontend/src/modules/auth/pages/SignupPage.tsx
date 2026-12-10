import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { Button, InlineError, TextField } from '@/shared/components';
import { NEW_PASSWORD_MIN_CHARACTERS } from '@/shared/validators/password';
import { authApi } from '../api/auth.api';
import { AuthCard, CheckEmailNotice } from '../components/AuthCard';
import { signupSchema, type SignupValues } from '../schemas/auth.schemas';

export const SignupPage = () => {
  const signup = useMutation({ mutationFn: authApi.signup });
  const form = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: { email: '', password: '', confirmPassword: '' },
  });

  return (
    <AuthCard
      title="Create an account"
      description="You verify your email before your first sign-in."
      footer={
        <span>
          Already registered?{' '}
          <Link to="/login" className="text-brand-600 hover:underline">
            Sign in
          </Link>
        </span>
      }
    >
      {signup.isSuccess ? (
        <CheckEmailNotice>
          If the address can be registered, a verification email is on its way. Open the link in it,
          then sign in.
        </CheckEmailNotice>
      ) : (
        <form
          onSubmit={form.handleSubmit((values) =>
            signup.mutate({ email: values.email, password: values.password }),
          )}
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
          <TextField
            label="Password"
            type="password"
            autoComplete="new-password"
            hint={`At least ${NEW_PASSWORD_MIN_CHARACTERS} characters. A passphrase works well.`}
            error={form.formState.errors.password?.message}
            {...form.register('password')}
          />
          <TextField
            label="Confirm password"
            type="password"
            autoComplete="new-password"
            error={form.formState.errors.confirmPassword?.message}
            {...form.register('confirmPassword')}
          />
          <InlineError error={signup.error} />
          <Button type="submit" className="w-full" loading={signup.isPending}>
            Create account
          </Button>
        </form>
      )}
    </AuthCard>
  );
};
