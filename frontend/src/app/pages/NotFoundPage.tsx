import { ButtonLink, EmptyState } from '@/shared/components';

export const NotFoundPage = () => (
  <div className="p-6">
    <EmptyState
      title="Page not found"
      description="The address does not match a page of this app."
      action={<ButtonLink to="/">Go to dashboard</ButtonLink>}
    />
  </div>
);
