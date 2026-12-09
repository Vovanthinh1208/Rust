import { Link } from 'react-router';
import { UserName } from '@/modules/users';
import { Card } from '@/shared/components';
import { formatDateTime } from '@/shared/utils/format';
import type { Post } from '../api/posts.api';
import { PostStateBadge } from './PostStateBadge';

export const PostCard = (props: { post: Post; currentAccountId: string }) => (
  <Card className="p-4 transition-shadow hover:shadow-md">
    <div className="flex items-start justify-between gap-3">
      <Link
        to={`/organizations/${props.post.organization_id}/posts/${props.post.id}`}
        className="text-ink hover:text-brand-700 min-w-0 font-semibold"
      >
        <span className="line-clamp-1">{props.post.title}</span>
      </Link>
      <PostStateBadge state={props.post.state} />
    </div>
    <p className="text-muted mt-1 line-clamp-2 text-sm whitespace-pre-line">{props.post.body}</p>
    <p className="text-muted mt-3 text-xs">
      <UserName
        organizationId={props.post.organization_id}
        accountId={props.post.author_id}
        currentAccountId={props.currentAccountId}
      />{' '}
      · {formatDateTime(props.post.created_at)}
      {props.post.attachment_ids.length > 0 &&
        ` · ${props.post.attachment_ids.length} attachment(s)`}
    </p>
  </Card>
);
