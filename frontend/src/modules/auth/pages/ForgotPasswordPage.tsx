import { Link } from 'react-router';
import { authApi } from '../api/auth.api';
import { AuthCard } from '../components/AuthCard';
import { EmailRequestForm } from '../components/EmailRequestForm';

export const ForgotPasswordPage = () => (
  <AuthCard
    title="Reset your password"
    description="We send a reset link to the email of a verified account."
    footer={
      <Link to="/login" className="text-brand-600 hover:underline">
        Back to sign in
      </Link>
    }
  >
    <EmailRequestForm
      submitLabel="Send reset link"
      sentMessage="If a verified account uses this address, a password reset email is on its way."
      request={authApi.requestPasswordReset}
    />
  </AuthCard>
);
