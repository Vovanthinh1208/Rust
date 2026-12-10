import { useMutation } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router';
import { Button, InlineError } from '@/shared/components';
import { authApi } from '../api/auth.api';
import { AuthCard, CheckEmailNotice } from '../components/AuthCard';
import { EmailRequestForm } from '../components/EmailRequestForm';
import { readFragmentToken } from '../schemas/auth.schemas';

/** Target of the verification mail link `PUBLIC_URL/verify-email#token=...`. */
export const VerifyEmailPage = () => {
  const location = useLocation();
  const token = readFragmentToken(location.hash);
  const confirm = useMutation({ mutationFn: authApi.confirmVerification });

  if (!token) {
    return (
      <AuthCard
        title="Resend verification email"
        footer={
          <Link to="/login" className="text-brand-600 hover:underline">
            Back to sign in
          </Link>
        }
      >
        <EmailRequestForm
          submitLabel="Send verification email"
          sentMessage="If the account exists and is not verified yet, a new verification email is on its way."
          request={authApi.requestVerification}
        />
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Verify your email"
      footer={
        <Link to="/login" className="text-brand-600 hover:underline">
          Go to sign in
        </Link>
      }
    >
      {confirm.isSuccess ? (
        <CheckEmailNotice>Your email is verified. You can sign in now.</CheckEmailNotice>
      ) : (
        <div className="space-y-4">
          <p className="text-muted text-sm">Confirm to finish the verification of your account.</p>
          <InlineError error={confirm.error} />
          <Button
            className="w-full"
            loading={confirm.isPending}
            onClick={() => confirm.mutate(token)}
          >
            Verify email
          </Button>
        </div>
      )}
    </AuthCard>
  );
};
