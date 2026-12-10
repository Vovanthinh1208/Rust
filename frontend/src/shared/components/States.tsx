import { AlertTriangle, Inbox } from 'lucide-react';
import type { ReactNode } from 'react';
import { describeError } from '@/services/api';
import { Button } from './Button';
import { cn } from '@/shared/utils/cn';

export const Spinner = (props: { label?: string }) => (
  <div role="status" className="text-muted flex items-center justify-center gap-2 py-10 text-sm">
    <span
      className="border-brand-500 size-4 animate-spin rounded-full border-2 border-t-transparent"
      aria-hidden
    />
    {props.label ?? 'Loading…'}
  </div>
);

export const Skeleton = (props: { className?: string }) => (
  <div className={cn('animate-pulse rounded-md bg-slate-200', props.className)} aria-hidden />
);

/** Placeholder rows while a list loads. */
export const LoadingSkeleton = (props: { rows?: number }) => (
  <div role="status" aria-label="Loading" className="space-y-3 py-2">
    {Array.from({ length: props.rows ?? 4 }, (_, index) => (
      <Skeleton key={index} className="h-10 w-full" />
    ))}
  </div>
);

export const EmptyState = (props: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) => (
  <div className="rounded-card border-border flex flex-col items-center justify-center gap-2 border border-dashed px-6 py-12 text-center">
    <Inbox className="size-8 text-slate-400" aria-hidden />
    <p className="text-ink font-medium">{props.title}</p>
    {props.description && <p className="text-muted max-w-md text-sm">{props.description}</p>}
    {props.action && <div className="mt-2">{props.action}</div>}
  </div>
);

export const ErrorState = (props: { error: unknown; title?: string; onRetry?: () => void }) => (
  <div
    role="alert"
    className="rounded-card border-danger-600/20 bg-danger-50 flex flex-col items-center justify-center gap-2 border px-6 py-10 text-center"
  >
    <AlertTriangle className="text-danger-600 size-7" aria-hidden />
    <p className="text-danger-700 font-medium">{props.title ?? 'Could not load this content'}</p>
    <p className="text-danger-700/90 max-w-md text-sm">{describeError(props.error)}</p>
    {props.onRetry && (
      <Button variant="secondary" size="sm" onClick={props.onRetry} className="mt-2">
        Retry
      </Button>
    )}
  </div>
);

/** Inline error under a form or above its buttons. */
export const InlineError = (props: { error: unknown }) =>
  props.error ? (
    <p role="alert" className="bg-danger-50 text-danger-700 rounded-lg px-3 py-2 text-sm">
      {describeError(props.error)}
    </p>
  ) : null;

/** Shown when the signed-in account lacks the role for a page. The API enforces the same rule. */
export const AccessDenied = (props: { description?: ReactNode }) => (
  <div
    role="alert"
    className="rounded-card border-border bg-surface flex flex-col items-center justify-center gap-2 border px-6 py-14 text-center"
  >
    <p className="text-4xl font-semibold text-slate-300">403</p>
    <p className="text-ink font-medium">Access denied</p>
    <p className="text-muted max-w-md text-sm">
      {props.description ?? 'Your role does not allow this page.'}
    </p>
  </div>
);
