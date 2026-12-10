import { Button } from './Button';

/** "Load more" control for the API's cursor lists. */
export const LoadMore = (props: { hasMore: boolean; loading: boolean; onLoadMore: () => void }) =>
  props.hasMore ? (
    <div className="flex justify-center pt-4">
      <Button variant="secondary" onClick={props.onLoadMore} loading={props.loading}>
        Load more
      </Button>
    </div>
  ) : null;

/** Previous/next control for numbered search pages (`page`, `has_next_page`). */
export const PageNavigator = (props: {
  page: number;
  hasNextPage: boolean;
  totalInWindow: number;
  onPageChange: (page: number) => void;
}) => (
  <nav
    aria-label="Pagination"
    className="text-muted flex items-center justify-between gap-3 pt-4 text-sm"
  >
    <span>
      Page {props.page} · {props.totalInWindow} matches
    </span>
    <div className="flex gap-2">
      <Button
        variant="secondary"
        size="sm"
        disabled={props.page <= 1}
        onClick={() => props.onPageChange(props.page - 1)}
      >
        Previous
      </Button>
      <Button
        variant="secondary"
        size="sm"
        disabled={!props.hasNextPage}
        onClick={() => props.onPageChange(props.page + 1)}
      >
        Next
      </Button>
    </div>
  </nav>
);
