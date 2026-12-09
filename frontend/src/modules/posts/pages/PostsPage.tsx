import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useCurrentOrganization } from '@/modules/organizations';
import {
  ButtonLink,
  EmptyState,
  ErrorState,
  FilterBar,
  LoadMore,
  LoadingSkeleton,
  PageHeader,
  PageNavigator,
  SearchInput,
  SegmentedControl,
} from '@/shared/components';
import { useDebouncedValue } from '@/shared/hooks/useDebouncedValue';
import type { PostListState } from '../api/posts.api';
import { PostCard } from '../components/PostCard';
import { usePostList, usePostSearch } from '../hooks/usePosts';

export const PostsPage = () => {
  const { organization, account } = useCurrentOrganization();
  const [state, setState] = useState<PostListState>('published');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const query = useDebouncedValue(search.trim());
  const list = usePostList(organization.id, state);
  const searchResult = usePostSearch(organization.id, query, page);

  const searching = query.length > 0;
  const posts = searching ? (searchResult.data?.items ?? []) : list.items;
  const pending = searching ? searchResult.isPending : list.isPending;
  const error = searching ? searchResult.error : list.error;
  const newPostLink = (
    <ButtonLink to={`/organizations/${organization.id}/posts/new`}>
      <Plus className="size-4" aria-hidden /> New post
    </ButtonLink>
  );

  return (
    <>
      <PageHeader
        title="Posts"
        description="Newest first. Search covers published posts and drafts you can read."
        actions={newPostLink}
      />
      <FilterBar>
        <SearchInput
          label="Search posts"
          placeholder="Search posts…"
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
        {!searching && (
          <SegmentedControl
            label="Post state"
            value={state}
            onChange={setState}
            options={[
              { value: 'published', label: 'Published' },
              { value: 'draft', label: 'Drafts' },
            ]}
          />
        )}
      </FilterBar>

      {pending ? (
        <LoadingSkeleton rows={5} />
      ) : error ? (
        <ErrorState
          error={error}
          onRetry={() => void (searching ? searchResult.refetch() : list.refetch())}
        />
      ) : posts.length === 0 ? (
        <EmptyState
          title={
            searching
              ? 'No posts match'
              : state === 'draft'
                ? 'No drafts'
                : 'No published posts yet'
          }
          action={searching ? undefined : newPostLink}
        />
      ) : (
        <>
          <div className="grid gap-3">
            {posts.map((post) => (
              <PostCard key={post.id} post={post} currentAccountId={account.id} />
            ))}
          </div>
          {searching && searchResult.data ? (
            <PageNavigator
              page={page}
              hasNextPage={searchResult.data.has_next_page}
              totalInWindow={searchResult.data.total_in_window}
              onPageChange={setPage}
            />
          ) : (
            <LoadMore
              hasMore={list.hasNextPage}
              loading={list.isFetchingNextPage}
              onLoadMore={() => void list.fetchNextPage()}
            />
          )}
        </>
      )}
    </>
  );
};
