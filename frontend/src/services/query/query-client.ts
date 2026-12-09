import { QueryClient } from '@tanstack/react-query';
import { ApiError } from '@/services/api';

/** Retries only transient failures. Client errors (4xx) are final. */
export const shouldRetryQuery = (failureCount: number, error: unknown) => {
  if (failureCount >= 2) return false;
  if (error instanceof ApiError) {
    return error.status === 0 || error.status === 503 || error.status === 502;
  }
  return false;
};

export const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: shouldRetryQuery,
        staleTime: 30_000,
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  });
