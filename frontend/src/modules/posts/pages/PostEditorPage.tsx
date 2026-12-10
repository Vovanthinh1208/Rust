import { useNavigate, useParams } from 'react-router';
import { useCurrentOrganization } from '@/modules/organizations';
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  PageHeader,
  useToast,
} from '@/shared/components';
import type { Post } from '../api/posts.api';
import { PostForm } from '../components/PostForm';
import { usePost, useSavePost } from '../hooks/usePosts';
import type { PostFormValues } from '../schemas/post.schemas';

const EditorForm = (props: { organizationId: string; post?: Post }) => {
  const save = useSavePost(props.organizationId);
  const navigate = useNavigate();
  const toast = useToast();
  const postsPath = `/organizations/${props.organizationId}/posts`;
  const defaults: PostFormValues = props.post
    ? {
        title: props.post.title,
        body: props.post.body,
        state: props.post.state === 'draft' ? 'draft' : 'published',
        attachmentIds: props.post.attachment_ids,
      }
    : { title: '', body: '', state: 'published', attachmentIds: [] };

  return (
    <Card className="p-5">
      <PostForm
        organizationId={props.organizationId}
        defaultValues={defaults}
        submitLabel={props.post ? 'Save changes' : 'Create post'}
        pending={save.isPending}
        error={save.error}
        onCancel={() => void navigate(props.post ? `${postsPath}/${props.post.id}` : postsPath)}
        onSubmit={(values) =>
          save.mutate(
            {
              postId: props.post?.id,
              body: {
                title: values.title,
                body: values.body,
                state: values.state,
                attachment_ids: values.attachmentIds,
                expected_version: props.post?.version ?? 0,
              },
            },
            {
              onSuccess: (post) => {
                toast.success(props.post ? 'Post saved.' : 'Post created.');
                void navigate(`${postsPath}/${post.id}`);
              },
            },
          )
        }
      />
    </Card>
  );
};

export const NewPostPage = () => {
  const { organization } = useCurrentOrganization();
  return (
    <>
      <PageHeader
        title="New post"
        breadcrumb={[
          { label: 'Posts', to: `/organizations/${organization.id}/posts` },
          { label: 'New post' },
        ]}
      />
      <EditorForm organizationId={organization.id} />
    </>
  );
};

export const EditPostPage = () => {
  const { postId = '' } = useParams();
  const { organization, permissions } = useCurrentOrganization();
  const post = usePost(organization.id, postId);

  if (post.isPending) return <LoadingSkeleton rows={6} />;
  if (post.isError) return <ErrorState error={post.error} onRetry={() => void post.refetch()} />;
  if (!permissions.canEditPost(post.data.author_id)) {
    return (
      <EmptyState
        title="You cannot edit this post"
        description="Only its author or the organization owner can edit it."
      />
    );
  }
  return (
    <>
      <PageHeader
        title="Edit post"
        breadcrumb={[
          { label: 'Posts', to: `/organizations/${organization.id}/posts` },
          { label: post.data.title, to: `/organizations/${organization.id}/posts/${post.data.id}` },
          { label: 'Edit' },
        ]}
      />
      <EditorForm organizationId={organization.id} post={post.data} />
    </>
  );
};
