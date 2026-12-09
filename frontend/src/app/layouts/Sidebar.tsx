import { Bell, Building2, LayoutDashboard, UserCog } from 'lucide-react';
import { NavLink } from 'react-router';
import { OrganizationSwitcher } from '@/modules/organizations';
import { cn } from '@/shared/utils/cn';
import { BrandMark } from './BrandMark';

const primaryNavigation = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/organizations', label: 'Organizations', icon: Building2, end: true },
  { to: '/notifications', label: 'Notifications', icon: Bell, end: false },
  { to: '/account', label: 'Account', icon: UserCog, end: false },
];

export const SidebarContent = (props: { onNavigate?: () => void }) => (
  <div className="flex h-full flex-col gap-6 px-3 py-5">
    <div className="px-3">
      <BrandMark />
    </div>
    <nav aria-label="Main" className="space-y-0.5">
      {primaryNavigation.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          onClick={props.onNavigate}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium',
              isActive
                ? 'bg-brand-50 text-brand-700'
                : 'hover:text-ink text-slate-600 hover:bg-slate-100',
            )
          }
        >
          <item.icon className="size-4" aria-hidden />
          {item.label}
        </NavLink>
      ))}
    </nav>
    <div className="min-h-0 flex-1 overflow-y-auto">
      <p className="text-muted px-3 pb-2 text-xs font-semibold tracking-wide uppercase">
        Your organizations
      </p>
      <OrganizationSwitcher onNavigate={props.onNavigate} />
    </div>
  </div>
);
