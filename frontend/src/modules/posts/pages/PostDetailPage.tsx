import { Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { AttachmentList } from '@/modules/files';
import { useCurrentOrganization } from '@/modules/organizations';
import { UserName } from '@/modules/users';
import { ApiError } from '@/services/api';
import {
  Button,
  ButtonLink,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  PageHeader,
  useToast,
} from '@/shared/components';
import { formatDateTime } from '@/shared/utils/format';
import { CommentSection } from '../components/CommentSection';
import { PostStateBadge } from '../components/PostStateBadge';
import { useDeletePost, usePost } from '../hooks/usePosts';

export const PostDetailPage = () => {
  const { postId = '' } = useParams();
  const { organization, account, permissions } = useCurrentOrganization();
  const post = usePost(organization.id, postId);
  const remove = useDeletePost(organization.id);
  const navigate = useNavigate();
  const toast = useToast();
  const [deleting, setDeleting] = useState(false);
  const postsPath = `/organizations/${organization.id}/posts`;

  if (post.isPending) return <LoadingSkeleton rows={6} />;
  if (post.isError) {
    if (post.error instanceof ApiError && post.error.status === 404) {
      return (
        <EmptyState
          title="Post not found"
          description="It was deleted, or it is a draft you cannot read."
        />
      );
    }
    return <ErrorState error={post.error} onRetry={() => void post.refetch()} />;
  }

  const data = post.data;
  const canEdit = permissions.canEditPost(data.author_id) && data.state !== 'deleted';

  return (
    <>
      <PageHeader
        title={data.title}
        breadcrumb={[{ label: 'Posts', to: postsPath }, { label: data.title }]}
        actions={
          canEdit && (
            <>
              <ButtonLink variant="secondary" to={`${postsPath}/${data.id}/edit`}>
                <Pencil className="size-4" aria-hidden /> Edit
              </ButtonLink>
              <Button variant="danger" onClick={() => setDeleting(true)}>
                <Trash2 className="size-4" aria-hidden /> Delete
              </Button>
            </>
          )
        }
      />
      <div className="space-y-6">
        <Card className="p-5">
          <div className="text-muted mb-4 flex flex-wrap items-center gap-2 text-sm">
            <PostStateBadge state={data.state} />
            <UserName
              organizationId={organization.id}
              accountId={data.author_id}
              currentAccountId={account.id}
            />
            <span>· Created {formatDateTime(data.created_at)}</span>
            <span>· Updated {formatDateTime(data.updated_at)}</span>
          </div>
          {/* The API stores plain text; render it as text, never as HTML. */}
          <p className="text-ink text-sm leading-relaxed whitespace-pre-line">{data.body}</p>
          {data.attachment_ids.length > 0 && (
            <div className="mt-5">
              <h2 className="mb-2 text-sm font-medium">Attachments</h2>
              <AttachmentList organizationId={organization.id} fileIds={data.attachment_ids} />
            </div>
          )}
        </Card>
        {data.state === 'published' && (
          <CommentSection post={data} currentAccountId={account.id} permissions={permissions} />
        )}
      </div>
      <ConfirmDialog
        open={deleting}
        title="Delete post"
        description="The post and its text are removed. This cannot be undone."
        pending={remove.isPending}
        error={remove.error}
        onClose={() => {
          remove.reset();
          setDeleting(false);
        }}
        onConfirm={() =>
          remove.mutate(
            { postId: data.id, expectedVersion: data.version },
            {
              onSuccess: () => {
                toast.success('Post deleted.');
                void navigate(postsPath, { replace: true });
              },
            },
          )
        }
      />
    </>
  );
};
