import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCursorList } from '@/shared/hooks/useCursorList';
import { notificationsApi, type NotificationPreferences } from '../api/notifications.api';

export const notificationKeys = {
  all: ['notifications'] as const,
  list: () => [...notificationKeys.all, 'list'] as const,
  unread: () => [...notificationKeys.all, 'unread-count'] as const,
  preferences: () => [...notificationKeys.all, 'preferences'] as const,
};

/** The API has no push channel for the browser; the header polls the unread count. */
const UNREAD_POLL_MS = 60_000;

export const useNotificationList = () =>
  useCursorList({
    queryKey: notificationKeys.list(),
    fetchPage: (query, signal) => notificationsApi.list(query, signal),
  });

export const useUnreadCount = () =>
  useQuery({
    queryKey: notificationKeys.unread(),
    queryFn: ({ signal }) => notificationsApi.unreadCount(signal),
    refetchInterval: UNREAD_POLL_MS,
    select: (data) => data.unread_count,
  });

export const useMarkNotificationsRead = () => {
  const queryClient = useQueryClient();
  const refresh = () => void queryClient.invalidateQueries({ queryKey: notificationKeys.all });
  return {
    one: useMutation({ mutationFn: notificationsApi.markRead, onSuccess: refresh }),
    all: useMutation({ mutationFn: notificationsApi.markAllRead, onSuccess: refresh }),
  };
};

export const useNotificationPreferences = () =>
  useQuery({
    queryKey: notificationKeys.preferences(),
    queryFn: ({ signal }) => notificationsApi.getPreferences(signal),
  });

export const useSaveNotificationPreferences = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NotificationPreferences) => notificationsApi.savePreferences(input),
    onSuccess: (data) => queryClient.setQueryData(notificationKeys.preferences(), data),
  });
};
