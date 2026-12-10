import { Badge } from '@/shared/components';
import type { Post } from '../api/posts.api';

export const PostStateBadge = (props: { state: Post['state'] }) =>
  props.state === 'published' ? (
    <Badge tone="success">Published</Badge>
  ) : props.state === 'draft' ? (
    <Badge tone="warning">Draft</Badge>
  ) : (
    <Badge>Deleted</Badge>
  );
