import { Building2 } from 'lucide-react';
import { NavLink } from 'react-router';
import { cn } from '@/shared/utils/cn';
import { useOrganizationList } from '../hooks/useOrganizations';

/** Sidebar list of the account's organizations. */
export const OrganizationSwitcher = (props: { onNavigate?: () => void }) => {
  const organizations = useOrganizationList();
  if (organizations.isPending) return <p className="text-muted px-3 text-xs">Loading…</p>;
  if (organizations.isError)
    return <p className="text-danger-600 px-3 text-xs">Could not load organizations.</p>;
  if (organizations.items.length === 0)
    return <p className="text-muted px-3 text-xs">No organizations yet.</p>;
  return (
    <ul className="space-y-0.5">
      {organizations.items.map((organization) => (
        <li key={organization.id}>
          <NavLink
            to={`/organizations/${organization.id}`}
            onClick={props.onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-2 truncate rounded-md px-3 py-1.5 text-sm',
                isActive
                  ? 'bg-brand-50 text-brand-700 font-medium'
                  : 'text-slate-600 hover:bg-slate-100',
              )
            }
          >
            <Building2 className="size-4 shrink-0" aria-hidden />
            <span className="truncate">{organization.name}</span>
          </NavLink>
        </li>
      ))}
    </ul>
  );
};
