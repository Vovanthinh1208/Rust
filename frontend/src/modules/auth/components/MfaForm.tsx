import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { Button, InlineError, SelectField, TextField } from '@/shared/components';
import { useCompleteMfa } from '../hooks/useSession';
import { mfaSchema, type MfaValues } from '../schemas/auth.schemas';

/** Second login step: a TOTP code or a single-use recovery code for the challenge. */
export const MfaForm = (props: {
  challenge: string;
  onSignedIn: () => void;
  onCancel: () => void;
}) => {
  const completeMfa = useCompleteMfa();
  const form = useForm<MfaValues>({
    resolver: zodResolver(mfaSchema),
    defaultValues: { kind: 'totp', code: '' },
  });

  const kind = useWatch({ control: form.control, name: 'kind' });

  const submit = form.handleSubmit(async (values) => {
    const result = await completeMfa
      .mutateAsync({ challenge: props.challenge, proof: { kind: values.kind, code: values.code } })
      .catch(() => null);
    if (result?.status === 'authenticated') props.onSignedIn();
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <SelectField
        label="Verification method"
        options={[
          { value: 'totp', label: 'Authenticator app code' },
          { value: 'recovery_code', label: 'Recovery code' },
        ]}
        {...form.register('kind')}
      />
      <TextField
        label="Code"
        autoComplete="one-time-code"
        inputMode={kind === 'totp' ? 'numeric' : 'text'}
        error={form.formState.errors.code?.message}
        {...form.register('code')}
      />
      <InlineError error={completeMfa.error} />
      <div className="flex gap-2">
        <Button variant="secondary" onClick={props.onCancel} className="flex-1">
          Back
        </Button>
        <Button type="submit" loading={completeMfa.isPending} className="flex-1">
          Verify
        </Button>
      </div>
    </form>
  );
};
