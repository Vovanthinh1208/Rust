import { Bell, Building2, Plus, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useOwnProfile } from '@/modules/account';
import { useSignedInAccount } from '@/modules/auth';
import { useUnreadCount } from '@/modules/notifications';
import { organizationRole, useOrganizationList } from '@/modules/organizations';
import {
  Badge,
  ButtonLink,
  Card,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  PageHeader,
  SectionCard,
} from '@/shared/components';

const StatTile = (props: { label: string; value: ReactNode; icon: ReactNode; to: string }) => (
  <Link to={props.to} className="block">
    <Card className="flex items-center gap-4 p-4 transition-shadow hover:shadow-md">
      <span className="bg-brand-50 text-brand-600 flex size-10 items-center justify-center rounded-lg">
        {props.icon}
      </span>
      <span>
        <span className="text-muted block text-sm">{props.label}</span>
        <span className="text-ink block text-xl font-semibold">{props.value}</span>
      </span>
    </Card>
  </Link>
);

export const DashboardPage = () => {
  const account = useSignedInAccount();
  const profile = useOwnProfile();
  const organizations = useOrganizationList();
  const unread = useUnreadCount();
  const greeting = profile.data?.display_name ?? account.email;

  return (
    <>
      <PageHeader title={`Welcome, ${greeting}`} description="An overview of your workspace." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatTile
          label="Organizations"
          to="/organizations"
          icon={<Building2 className="size-5" aria-hidden />}
          value={
            organizations.isPending
              ? '…'
              : `${organizations.items.length}${organizations.hasNextPage ? '+' : ''}`
          }
        />
        <StatTile
          label="Unread notifications"
          to="/notifications"
          icon={<Bell className="size-5" aria-hidden />}
          value={unread.data ?? '…'}
        />
        <StatTile
          label="Two-step verification"
          to="/account"
          icon={<ShieldCheck className="size-5" aria-hidden />}
          value={account.mfa_enabled ? 'On' : 'Off'}
        />
      </div>
      {profile.data === null && (
        <Card className="border-warning-700/20 bg-warning-50 text-warning-700 mb-6 p-4 text-sm">
          You have no profile yet, so other members do not see you in their member lists.{' '}
          <Link to="/account" className="font-medium underline">
            Create your profile
          </Link>
          .
        </Card>
      )}
      <SectionCard
        title="Your organizations"
        actions={
          <ButtonLink to="/organizations" size="sm" variant="secondary">
            <Plus className="size-4" aria-hidden /> Manage
          </ButtonLink>
        }
      >
        {organizations.isPending ? (
          <LoadingSkeleton rows={3} />
        ) : organizations.isError ? (
          <ErrorState error={organizations.error} onRetry={() => void organizations.refetch()} />
        ) : organizations.items.length === 0 ? (
          <EmptyState
            title="No organizations yet"
            action={<ButtonLink to="/organizations">Create an organization</ButtonLink>}
          />
        ) : (
          <ul className="divide-border divide-y">
            {organizations.items.slice(0, 8).map((organization) => (
              <li key={organization.id} className="flex items-center justify-between gap-3 py-2.5">
                <Link
                  to={`/organizations/${organization.id}/posts`}
                  className="text-ink hover:text-brand-700 font-medium"
                >
                  {organization.name}
                </Link>
                {organizationRole(organization, account.id) === 'owner' ? (
                  <Badge tone="brand">Owner</Badge>
                ) : (
                  <Badge>Member</Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </>
  );
};
