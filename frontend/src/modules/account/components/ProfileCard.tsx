import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  Button,
  ErrorState,
  InlineError,
  LoadingSkeleton,
  SectionCard,
  TextAreaField,
  TextField,
  useToast,
} from '@/shared/components';
import type { Profile } from '../api/account.api';
import { useOwnProfile, useSaveProfile } from '../hooks/useAccount';
import { profileFormSchema, type ProfileFormValues } from '../schemas/account.schemas';

const ProfileForm = (props: { profile: Profile | null }) => {
  const save = useSaveProfile();
  const toast = useToast();
  const form = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: {
      displayName: props.profile?.display_name ?? '',
      bio: props.profile?.bio ?? '',
    },
  });
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={form.handleSubmit((values) =>
        save.mutate(
          {
            display_name: values.displayName,
            bio: values.bio,
            expected_version: props.profile?.version ?? 0,
          },
          { onSuccess: () => toast.success('Profile saved.') },
        ),
      )}
    >
      <TextField
        label="Display name"
        error={form.formState.errors.displayName?.message}
        {...form.register('displayName')}
      />
      <TextAreaField
        label="Bio"
        rows={3}
        error={form.formState.errors.bio?.message}
        {...form.register('bio')}
      />
      <InlineError error={save.error} />
      <div className="flex justify-end">
        <Button type="submit" loading={save.isPending}>
          {props.profile ? 'Save profile' : 'Create profile'}
        </Button>
      </div>
    </form>
  );
};

export const ProfileCard = () => {
  const profile = useOwnProfile();
  return (
    <SectionCard
      title="Profile"
      description="Members of your organizations see your display name and bio."
    >
      {profile.isPending ? (
        <LoadingSkeleton rows={2} />
      ) : profile.isError ? (
        <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />
      ) : (
        // Remount when the version changes so the form shows the saved values.
        <ProfileForm key={profile.data?.version ?? 'new'} profile={profile.data} />
      )}
    </SectionCard>
  );
};
