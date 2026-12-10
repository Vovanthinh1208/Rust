import type { Account } from '@/modules/auth';
import {
  Button,
  EmptyState,
  ErrorState,
  InlineError,
  LoadingSkeleton,
  SectionCard,
} from '@/shared/components';
import { useIdentities, useUnlinkIdentity } from '../hooks/useAccount';

/** Linked OIDC identities. Linking a new provider needs server OIDC configuration (not set up here). */
export const IdentitiesCard = (props: { account: Account }) => {
  const identities = useIdentities();
  const unlink = useUnlinkIdentity();
  return (
    <SectionCard title="Linked sign-in providers">
      {identities.isPending ? (
        <LoadingSkeleton rows={1} />
      ) : identities.isError ? (
        <ErrorState error={identities.error} onRetry={() => void identities.refetch()} />
      ) : identities.data.length === 0 ? (
        <EmptyState
          title="No linked providers"
          description="This account signs in with a password."
        />
      ) : (
        <ul className="divide-border divide-y text-sm">
          {identities.data.map((identity) => (
            <li key={identity.id} className="flex items-center justify-between gap-3 py-2">
              <span className="break-all">{identity.issuer}</span>
              <Button
                variant="ghost"
                size="sm"
                className="text-danger-600"
                // The last sign-in method cannot be removed from an account without a password.
                disabled={!props.account.has_password && identities.data.length === 1}
                loading={unlink.isPending && unlink.variables === identity.id}
                onClick={() => unlink.mutate(identity.id)}
              >
                Unlink
              </Button>
            </li>
          ))}
        </ul>
      )}
      <InlineError error={unlink.error} />
    </SectionCard>
  );
};
