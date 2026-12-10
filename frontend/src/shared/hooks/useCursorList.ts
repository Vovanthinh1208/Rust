import { useInfiniteQuery, type QueryKey } from '@tanstack/react-query';
import { DEFAULT_PAGE_LIMIT, type CursorPage, type CursorPageQuery } from '@/services/api';

/**
 * Loads a cursor list page by page (`limit` + opaque `next_cursor`).
 * @returns The query state plus the flattened `items` of every loaded page.
 */
export const useCursorList = <T>(options: {
  queryKey: QueryKey;
  fetchPage: (query: CursorPageQuery, signal: AbortSignal) => Promise<CursorPage<T>>;
  limit?: number;
  enabled?: boolean;
}) => {
  const query = useInfiniteQuery({
    queryKey: options.queryKey,
    enabled: options.enabled ?? true,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      options.fetchPage({ limit: options.limit ?? DEFAULT_PAGE_LIMIT, cursor: pageParam }, signal),
    getNextPageParam: (lastPage) => lastPage.next_cursor ?? null,
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  return { ...query, items };
};
