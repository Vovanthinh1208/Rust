import { shortId } from '@/shared/utils/format';
import { useUserProfile } from '../hooks/useUsers';

/**
 * Display name of an organization member. Members without a profile, or former members,
 * show a short account ID instead.
 */
export const UserName = (props: {
  organizationId: string;
  accountId: string;
  currentAccountId?: string;
}) => {
  const profile = useUserProfile(props.organizationId, props.accountId);
  const name = profile.data?.display_name ?? shortId(props.accountId);
  return (
    <span title={props.accountId}>
      {name}
      {props.currentAccountId === props.accountId && <span className="text-muted"> (you)</span>}
    </span>
  );
};
