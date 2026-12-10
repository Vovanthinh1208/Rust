import { describeError } from '@/services/api';
import { ErrorState, LoadingSkeleton, SectionCard, useToast } from '@/shared/components';
import type { NotificationPreferences } from '../api/notifications.api';
import {
  useNotificationPreferences,
  useSaveNotificationPreferences,
} from '../hooks/useNotifications';

const options: { key: keyof NotificationPreferences; label: string; hint: string }[] = [
  {
    key: 'post_comments',
    label: 'Comments on my posts',
    hint: 'Add an inbox item when someone comments on your post.',
  },
  {
    key: 'push_enabled',
    label: 'Push notifications',
    hint: 'Send to registered mobile devices. The web app does not register devices.',
  },
];

export const NotificationPreferencesCard = () => {
  const preferences = useNotificationPreferences();
  const save = useSaveNotificationPreferences();
  const toast = useToast();

  return (
    <SectionCard title="Notifications">
      {preferences.isPending ? (
        <LoadingSkeleton rows={2} />
      ) : preferences.isError ? (
        <ErrorState error={preferences.error} onRetry={() => void preferences.refetch()} />
      ) : (
        <ul className="space-y-3">
          {options.map((option) => (
            <li key={option.key}>
              <label className="flex items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={preferences.data[option.key]}
                  disabled={save.isPending}
                  onChange={(event) =>
                    save.mutate(
                      { ...preferences.data, [option.key]: event.target.checked },
                      {
                        onSuccess: () => toast.success('Preferences saved.'),
                        onError: (error) => toast.error(describeError(error)),
                      },
                    )
                  }
                />
                <span>
                  <span className="font-medium">{option.label}</span>
                  <span className="text-muted block text-xs">{option.hint}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
};
