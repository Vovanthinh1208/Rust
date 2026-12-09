import { CheckCheck, MessageSquare } from 'lucide-react';
import { Link } from 'react-router';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadMore,
  LoadingSkeleton,
  PageHeader,
  useToast,
} from '@/shared/components';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/format';
import { useMarkNotificationsRead, useNotificationList } from '../hooks/useNotifications';

export const NotificationsPage = () => {
  const notifications = useNotificationList();
  const markRead = useMarkNotificationsRead();
  const toast = useToast();

  return (
    <>
      <PageHeader
        title="Notifications"
        actions={
          <Button
            variant="secondary"
            loading={markRead.all.isPending}
            onClick={() =>
              markRead.all.mutate(undefined, {
                onSuccess: (result) => toast.success(`${result.updated} marked as read.`),
              })
            }
          >
            <CheckCheck className="size-4" aria-hidden /> Mark all as read
          </Button>
        }
      />
      {notifications.isPending ? (
        <LoadingSkeleton />
      ) : notifications.isError ? (
        <ErrorState error={notifications.error} onRetry={() => void notifications.refetch()} />
      ) : notifications.items.length === 0 ? (
        <EmptyState
          title="You are all caught up"
          description="Comments on your posts appear here."
        />
      ) : (
        <Card>
          <ul className="divide-border divide-y">
            {notifications.items.map((item) => (
              <li
                key={item.id}
                className={cn(
                  'flex items-start gap-3 px-4 py-3',
                  !item.read_at && 'bg-brand-50/50',
                )}
              >
                <MessageSquare className="text-brand-600 mt-0.5 size-4" aria-hidden />
                <div className="min-w-0 flex-1 text-sm">
                  <Link
                    to={`/organizations/${item.organization_id}/posts/${item.post_id}`}
                    className="text-ink hover:text-brand-700 font-medium"
                    onClick={() => !item.read_at && markRead.one.mutate(item.id)}
                  >
                    New comment on your post
                  </Link>
                  <p className="text-muted text-xs">{formatDateTime(item.created_at)}</p>
                </div>
                {!item.read_at && (
                  <Button variant="ghost" size="sm" onClick={() => markRead.one.mutate(item.id)}>
                    Mark read
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <LoadMore
        hasMore={notifications.hasNextPage}
        loading={notifications.isFetchingNextPage}
        onLoadMore={() => void notifications.fetchNextPage()}
      />
    </>
  );
};
