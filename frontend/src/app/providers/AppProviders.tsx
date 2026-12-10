import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { resetToSignedOut } from '@/modules/auth';
import { onUnauthorized } from '@/services/api';
import { createQueryClient } from '@/services/query/query-client';
import { ToastProvider } from '@/shared/components';

/**
 * Query cache, toasts, and the global 401 rule: when the API reports that the session is
 * missing, expired, or revoked, forget the account so route guards return to sign-in.
 * The API uses opaque sessions without refresh tokens; there is nothing to refresh.
 */
export const AppProviders = (props: { children: ReactNode }) => {
  const [queryClient] = useState(createQueryClient);

  useEffect(() => onUnauthorized(() => resetToSignedOut(queryClient)), [queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>{props.children}</ToastProvider>
    </QueryClientProvider>
  );
};
