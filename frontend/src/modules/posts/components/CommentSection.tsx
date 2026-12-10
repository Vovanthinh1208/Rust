import { zodResolver } from '@hookform/resolvers/zod';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { OrganizationPermissions } from '@/modules/organizations';
import { UserName } from '@/modules/users';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  InlineError,
  LoadMore,
  LoadingSkeleton,
  SectionCard,
  TextAreaField,
  useToast,
} from '@/shared/components';
import { formatDateTime } from '@/shared/utils/format';
import type { Comment, Post } from '../api/posts.api';
import { useCommentMutations, useComments } from '../hooks/usePosts';
import { commentFormSchema, type CommentFormValues } from '../schemas/post.schemas';

/** Comments of a published post. Drafts cannot have comments. */
export const CommentSection = (props: {
  post: Post;
  currentAccountId: string;
  permissions: OrganizationPermissions;
}) => {
  const organizationId = props.post.organization_id;
  const comments = useComments(organizationId, props.post.id);
  const { create, remove } = useCommentMutations(organizationId, props.post.id);
  const toast = useToast();
  const [pendingDelete, setPendingDelete] = useState<Comment | null>(null);
  const form = useForm<CommentFormValues>({
    resolver: zodResolver(commentFormSchema),
    defaultValues: { body: '' },
  });

  return (
    <SectionCard title="Comments">
      <form
        noValidate
        className="mb-5 space-y-3"
        onSubmit={form.handleSubmit((values) =>
          create.mutate(values.body, {
            onSuccess: () => {
              form.reset();
              toast.success('Comment posted.');
            },
          }),
        )}
      >
        <TextAreaField
          label="Add a comment"
          rows={3}
          error={form.formState.errors.body?.message}
          {...form.register('body')}
        />
        <InlineError error={create.error} />
        <div className="flex justify-end">
          <Button type="submit" loading={create.isPending}>
            Post comment
          </Button>
        </div>
      </form>

      {comments.isPending ? (
        <LoadingSkeleton rows={2} />
      ) : comments.isError ? (
        <ErrorState error={comments.error} onRetry={() => void comments.refetch()} />
      ) : comments.items.length === 0 ? (
        <EmptyState title="No comments yet" />
      ) : (
        <ul className="divide-border divide-y">
          {comments.items.map((comment) => (
            <li key={comment.id} className="py-3">
              <div className="text-muted flex items-center justify-between gap-2 text-xs">
                <span>
                  <UserName
                    organizationId={organizationId}
                    accountId={comment.author_id}
                    currentAccountId={props.currentAccountId}
                  />{' '}
                  · {formatDateTime(comment.created_at)}
                </span>
                {props.permissions.canDeleteComment({
                  authorId: comment.author_id,
                  postAuthorId: props.post.author_id,
                }) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger-600"
                    aria-label="Delete comment"
                    onClick={() => setPendingDelete(comment)}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                )}
              </div>
              <p className="text-ink mt-1 text-sm whitespace-pre-line">{comment.body}</p>
            </li>
          ))}
        </ul>
      )}
      <LoadMore
        hasMore={comments.hasNextPage}
        loading={comments.isFetchingNextPage}
        onLoadMore={() => void comments.fetchNextPage()}
      />

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete comment"
        description="The comment text is removed for everyone."
        pending={remove.isPending}
        error={remove.error}
        onClose={() => {
          remove.reset();
          setPendingDelete(null);
        }}
        onConfirm={() => {
          if (!pendingDelete) return;
          remove.mutate(
            { commentId: pendingDelete.id, expectedVersion: pendingDelete.version },
            {
              onSuccess: () => {
                toast.success('Comment deleted.');
                setPendingDelete(null);
              },
            },
          );
        }}
      />
    </SectionCard>
  );
};
