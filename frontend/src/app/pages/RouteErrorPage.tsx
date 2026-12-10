import { useRouteError } from 'react-router';
import { ErrorState } from '@/shared/components';

/** Catches render errors in a route so one broken page does not blank the app. */
export const RouteErrorPage = () => {
  const error = useRouteError();
  return (
    <div className="p-6">
      <ErrorState
        error={error}
        title="This page failed to render"
        onRetry={() => window.location.reload()}
      />
    </div>
  );
};
