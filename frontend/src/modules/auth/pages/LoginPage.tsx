import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { AuthCard } from '../components/AuthCard';
import { LoginForm } from '../components/LoginForm';
import { MfaForm } from '../components/MfaForm';
import { safeReturnPath } from '../utils/return-path';

export const LoginPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [challenge, setChallenge] = useState<string | null>(null);
  const goToApp = () =>
    void navigate(safeReturnPath(searchParams.get('returnTo')), { replace: true });

  if (challenge) {
    return (
      <AuthCard
        title="Two-step verification"
        description="Enter the code from your authenticator app or a recovery code."
      >
        <MfaForm challenge={challenge} onSignedIn={goToApp} onCancel={() => setChallenge(null)} />
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Sign in"
      description="Use the email and password of a verified account."
      footer={
        <div className="flex flex-col gap-2">
          <Link to="/forgot-password" className="text-brand-600 hover:underline">
            Forgot your password?
          </Link>
          <Link to="/verify-email" className="text-brand-600 hover:underline">
            Resend the verification email
          </Link>
          <span>
            No account?{' '}
            <Link to="/signup" className="text-brand-600 hover:underline">
              Create one
            </Link>
          </span>
        </div>
      }
    >
      <LoginForm onMfaRequired={setChallenge} onSignedIn={goToApp} />
    </AuthCard>
  );
};
