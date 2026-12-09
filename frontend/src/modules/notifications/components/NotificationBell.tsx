import { Bell } from 'lucide-react';
import { Link } from 'react-router';
import { useUnreadCount } from '../hooks/useNotifications';

export const NotificationBell = () => {
  const unread = useUnreadCount();
  const count = unread.data ?? 0;
  return (
    <Link
      to="/notifications"
      className="text-muted hover:text-ink relative inline-flex size-10 items-center justify-center rounded-lg hover:bg-slate-100"
      aria-label={count > 0 ? `Notifications, ${count} unread` : 'Notifications'}
    >
      <Bell className="size-5" aria-hidden />
      {count > 0 && (
        <span className="bg-danger-600 absolute top-1.5 right-1.5 min-w-4 rounded-full px-1 text-center text-[10px] leading-4 font-semibold text-white">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  );
};
