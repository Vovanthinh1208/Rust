import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { Account } from '@/modules/auth';
import {
  Badge,
  Button,
  InlineError,
  SectionCard,
  SelectField,
  TextField,
} from '@/shared/components';
import { accountApi, type TotpEnrollment } from '../api/account.api';
import {
  mfaProofSchema,
  totpCodeSchema,
  type MfaProofValues,
  type TotpCodeValues,
} from '../schemas/account.schemas';
import { totpSecretFromUrl } from '../utils/totp';
import { RecoveryCodeList, SignInAgainNotice } from './SignInAgainNotice';

const EnableTotp = () => {
  const begin = useMutation({ mutationFn: accountApi.beginTotp });
  const confirm = useMutation({ mutationFn: accountApi.confirmTotp });
  const form = useForm<TotpCodeValues>({
    resolver: zodResolver(totpCodeSchema),
    defaultValues: { code: '' },
  });

  if (confirm.data) {
    return (
      <div className="space-y-4">
        <RecoveryCodeList codes={confirm.data.recovery_codes} />
        <SignInAgainNotice message="Two-step verification is on. Every session is signed out." />
      </div>
    );
  }
  if (!begin.data) {
    return (
      <div className="space-y-3">
        <InlineError error={begin.error} />
        <Button onClick={() => begin.mutate()} loading={begin.isPending}>
          Set up authenticator app
        </Button>
      </div>
    );
  }
  const enrollment: TotpEnrollment = begin.data;
  const secret = totpSecretFromUrl(enrollment.authenticator_url);
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={form.handleSubmit((values) =>
        confirm.mutate({ challenge: enrollment.challenge, code: values.code }),
      )}
    >
      <ol className="text-muted list-decimal space-y-2 pl-5 text-sm">
        <li>
          Open{' '}
          <a href={enrollment.authenticator_url} className="text-brand-600 hover:underline">
            this setup link
          </a>{' '}
          on a device with an authenticator app, or enter the secret manually:
          {secret && (
            <code className="text-ink mt-1 block rounded bg-slate-100 px-2 py-1 font-mono text-xs break-all">
              {secret}
            </code>
          )}
        </li>
        <li>Enter the current code from the app.</li>
      </ol>
      <TextField
        label="Authenticator code"
        inputMode="numeric"
        autoComplete="one-time-code"
        error={form.formState.errors.code?.message}
        {...form.register('code')}
      />
      <InlineError error={confirm.error} />
      <Button type="submit" loading={confirm.isPending}>
        Turn on
      </Button>
    </form>
  );
};

/** Proof form for disabling MFA or replacing recovery codes. */
const MfaProofForm = (props: {
  submitLabel: string;
  danger?: boolean;
  pending: boolean;
  error: unknown;
  onSubmit: (values: MfaProofValues) => void;
}) => {
  const form = useForm<MfaProofValues>({
    resolver: zodResolver(mfaProofSchema),
    defaultValues: { kind: 'totp', code: '' },
  });
  return (
    <form noValidate className="space-y-3" onSubmit={form.handleSubmit(props.onSubmit)}>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          label="Proof"
          options={[
            { value: 'totp', label: 'Authenticator code' },
            { value: 'recovery_code', label: 'Recovery code' },
          ]}
          {...form.register('kind')}
        />
        <TextField
          label="Code"
          autoComplete="one-time-code"
          error={form.formState.errors.code?.message}
          {...form.register('code')}
        />
      </div>
      <InlineError error={props.error} />
      <Button type="submit" variant={props.danger ? 'danger' : 'secondary'} loading={props.pending}>
        {props.submitLabel}
      </Button>
    </form>
  );
};

const ManageTotp = () => {
  const [action, setAction] = useState<'codes' | 'disable' | null>(null);
  const regenerate = useMutation({ mutationFn: accountApi.regenerateRecoveryCodes });
  const disable = useMutation({ mutationFn: accountApi.disableTotp });

  if (regenerate.data) {
    return (
      <div className="space-y-4">
        <RecoveryCodeList codes={regenerate.data.recovery_codes} />
        <SignInAgainNotice message="Old recovery codes no longer work. Every session is signed out." />
      </div>
    );
  }
  if (disable.isSuccess)
    return (
      <SignInAgainNotice message="Two-step verification is off. Every session is signed out." />
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => setAction('codes')}>
          Replace recovery codes
        </Button>
        <Button variant="danger" onClick={() => setAction('disable')}>
          Turn off
        </Button>
      </div>
      {action === 'codes' && (
        <MfaProofForm
          submitLabel="Replace recovery codes"
          pending={regenerate.isPending}
          error={regenerate.error}
          onSubmit={(proof) => regenerate.mutate(proof)}
        />
      )}
      {action === 'disable' && (
        <MfaProofForm
          submitLabel="Turn off two-step verification"
          danger
          pending={disable.isPending}
          error={disable.error}
          onSubmit={(proof) => disable.mutate(proof)}
        />
      )}
    </div>
  );
};

export const MfaCard = (props: { account: Account }) => (
  <SectionCard
    title="Two-step verification"
    description="Changes need a sign-in within the last 5 minutes and sign out every session."
    actions={props.account.mfa_enabled ? <Badge tone="success">On</Badge> : <Badge>Off</Badge>}
  >
    {props.account.mfa_enabled ? <ManageTotp /> : <EnableTotp />}
  </SectionCard>
);
