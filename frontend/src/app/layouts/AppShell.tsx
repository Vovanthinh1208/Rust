import { LogOut, Menu, X } from 'lucide-react';
import { Outlet } from 'react-router';
import { useSignedInAccount, useSignOut } from '@/modules/auth';
import { NotificationBell } from '@/modules/notifications';
import { Button } from '@/shared/components';
import { useUiStore } from '@/store/ui-store';
import { SidebarContent } from './Sidebar';

/** Signed-in layout: fixed sidebar on desktop, drawer navigation on mobile. */
export const AppShell = () => {
  const account = useSignedInAccount();
  const signOut = useSignOut();
  const mobileOpen = useUiStore((state) => state.mobileNavigationOpen);
  const setMobileOpen = useUiStore((state) => state.setMobileNavigationOpen);

  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="focus:bg-surface sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <aside className="border-border bg-surface fixed inset-y-0 left-0 hidden w-64 border-r lg:block">
        <SidebarContent />
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
        >
          <button
            type="button"
            className="absolute inset-0 bg-slate-900/40"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="bg-surface relative h-full w-72 max-w-[85vw] shadow-xl">
            <Button
              variant="ghost"
              size="sm"
              className="absolute top-4 right-3"
              aria-label="Close navigation"
              onClick={() => setMobileOpen(false)}
            >
              <X className="size-4" aria-hidden />
            </Button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="border-border bg-surface/90 sticky top-0 z-30 flex h-16 items-center gap-3 border-b px-4 backdrop-blur sm:px-6">
          <Button
            variant="ghost"
            size="sm"
            className="lg:hidden"
            aria-label="Open navigation"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="size-5" aria-hidden />
          </Button>
          <div className="ml-auto flex items-center gap-2">
            <NotificationBell />
            <span
              className="text-muted hidden max-w-56 truncate text-sm sm:inline"
              title={account.email}
            >
              {account.email}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => signOut.mutate({})}
              loading={signOut.isPending}
            >
              {!signOut.isPending && <LogOut className="size-4" aria-hidden />} Sign out
            </Button>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
