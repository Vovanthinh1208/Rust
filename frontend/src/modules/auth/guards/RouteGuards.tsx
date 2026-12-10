import { Navigate, Outlet, useLocation } from 'react-router';
import { ErrorState, Spinner } from '@/shared/components';
import { SignedInAccountContext } from '../hooks/signed-in-account-context';
import { useCurrentAccount } from '../hooks/useSession';

/** Renders child routes only for a signed-in, verified account (the API refuses others). */
export const RequireAuth = () => {
  const location = useLocation();
  const account = useCurrentAccount();
  if (account.isPending) return <Spinner label="Checking your session…" />;
  if (account.isError) {
    return (
      <div className="p-6">
        <ErrorState error={account.error} onRetry={() => void account.refetch()} />
      </div>
    );
  }
  if (!account.data) {
    const returnTo = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?returnTo=${encodeURIComponent(returnTo)}`} replace />;
  }
  return (
    <SignedInAccountContext.Provider value={account.data}>
      <Outlet />
    </SignedInAccountContext.Provider>
  );
};

/** Sends signed-in users away from sign-in and sign-up pages. */
export const RequireGuest = () => {
  const account = useCurrentAccount();
  if (account.isPending) return <Spinner label="Checking your session…" />;
  if (account.data) return <Navigate to="/" replace />;
  return <Outlet />;
};
