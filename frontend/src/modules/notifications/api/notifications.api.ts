import {
  apiRequest,
  endpoints,
  type CursorPage,
  type CursorPageQuery,
  type Schemas,
} from '@/services/api';

export type Notification = Schemas['NotificationOutput'];
export type NotificationPreferences = Schemas['NotificationPreferencesOutput'];

export const notificationsApi = {
  list: (query: CursorPageQuery, signal?: AbortSignal) =>
    apiRequest<CursorPage<Notification>>(endpoints.notifications.root, { query, signal }),
  unreadCount: (signal?: AbortSignal) =>
    apiRequest<Schemas['UnreadOutput']>(endpoints.notifications.unreadCount, { signal }),
  markRead: (notificationId: string) =>
    apiRequest<void>(endpoints.notifications.read(notificationId), { method: 'PUT' }),
  /** Marks up to 1,000 currently visible notifications as read. */
  markAllRead: () =>
    apiRequest<Schemas['ReadBatchOutput']>(endpoints.notifications.readBatch, { method: 'POST' }),
  getPreferences: (signal?: AbortSignal) =>
    apiRequest<NotificationPreferences>(endpoints.account.notificationPreferences, { signal }),
  savePreferences: (input: NotificationPreferences) =>
    apiRequest<NotificationPreferences>(endpoints.account.notificationPreferences, {
      method: 'PUT',
      body: input,
    }),
};
