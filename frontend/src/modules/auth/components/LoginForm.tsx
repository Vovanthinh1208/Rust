import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Button, InlineError, TextField } from '@/shared/components';
import { useLogin } from '../hooks/useSession';
import { loginSchema, type LoginValues } from '../schemas/auth.schemas';

export const LoginForm = (props: {
  onMfaRequired: (challenge: string) => void;
  onSignedIn: () => void;
}) => {
  const login = useLogin();
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const submit = form.handleSubmit(async (values) => {
    const result = await login.mutateAsync(values).catch(() => null);
    if (!result) return;
    if (result.status === 'mfa_required') props.onMfaRequired(result.challenge);
    else props.onSignedIn();
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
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
        autoComplete="current-password"
        error={form.formState.errors.password?.message}
        {...form.register('password')}
      />
      <InlineError error={login.error} />
      <Button type="submit" className="w-full" loading={login.isPending}>
        Sign in
      </Button>
    </form>
  );
};
