import { formatDateTime } from '@/shared/utils/format';
import type { ApiClient } from '../api/api-access.api';

/** Current budgets. Only an operator allocates quotas; new clients start at zero. */
export const QuotaSummary = (props: { quota: ApiClient['quota'] }) => (
  <dl className="grid gap-4 text-sm sm:grid-cols-2">
    <div>
      <dt className="text-muted">This minute</dt>
      <dd className="mt-1 font-medium">
        {props.quota.minute_used} / {props.quota.minute_limit}
      </dd>
      <dd className="text-muted text-xs">Resets {formatDateTime(props.quota.minute_resets_at)}</dd>
    </div>
    <div>
      <dt className="text-muted">This month</dt>
      <dd className="mt-1 font-medium">
        {props.quota.month_used} / {props.quota.month_limit}
      </dd>
      <dd className="text-muted text-xs">Resets {formatDateTime(props.quota.month_resets_at)}</dd>
    </div>
  </dl>
);
