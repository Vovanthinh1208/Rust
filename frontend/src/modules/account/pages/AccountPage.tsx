import { Copy } from 'lucide-react';
import { useSignedInAccount } from '@/modules/auth';
import { NotificationPreferencesCard } from '@/modules/notifications';
import { Badge, Button, PageHeader, SectionCard, useToast } from '@/shared/components';
import { DeactivateAccountCard } from '../components/DeactivateAccountCard';
import { IdentitiesCard } from '../components/IdentitiesCard';
import { MfaCard } from '../components/MfaCard';
import { PasswordCard } from '../components/PasswordCard';
import { ProfileCard } from '../components/ProfileCard';
import { SessionsCard } from '../components/SessionsCard';

export const AccountPage = () => {
  const account = useSignedInAccount();
  const toast = useToast();
  return (
    <>
      <PageHeader title="Account" description="Your profile, security settings, and sessions." />
      <div className="grid gap-6">
        <SectionCard title="Account">
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted">Email</dt>
              <dd className="mt-1 flex items-center gap-2">
                {account.email} {account.verified && <Badge tone="success">Verified</Badge>}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Account ID (share it to be added to an organization)</dt>
              <dd className="mt-1 flex items-center gap-2">
                <code className="font-mono text-xs break-all">{account.id}</code>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Copy account ID"
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(account.id)
                      .then(() => toast.success('Account ID copied.'))
                  }
                >
                  <Copy className="size-4" aria-hidden />
                </Button>
              </dd>
            </div>
          </dl>
        </SectionCard>
        <ProfileCard />
        <PasswordCard account={account} />
        <MfaCard account={account} />
        <SessionsCard />
        <NotificationPreferencesCard />
        <IdentitiesCard account={account} />
        <DeactivateAccountCard />
      </div>
    </>
  );
};
