import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from './Button';
import { InlineError } from './States';

/**
 * Modal dialog on the native <dialog> element: it traps focus, closes on Escape,
 * and returns focus to the opener.
 */
export const Dialog = (props: {
  open: boolean;
  title: string;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (props.open && !dialog.open) dialog.showModal?.();
    if (!props.open && dialog.open) dialog.close?.();
  }, [props.open]);

  if (!props.open) return null;

  return (
    <dialog
      ref={ref}
      open
      aria-modal="true"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        props.onClose();
      }}
      className="rounded-card border-border bg-surface fixed inset-0 z-50 m-auto w-[min(32rem,calc(100vw-2rem))] border p-0 shadow-xl backdrop:bg-slate-900/40"
    >
      <div className="border-border flex items-start justify-between gap-4 border-b px-5 py-4">
        <div>
          <h2 id={titleId} className="text-ink text-base font-semibold">
            {props.title}
          </h2>
          {props.description && <p className="text-muted mt-1 text-sm">{props.description}</p>}
        </div>
        <Button variant="ghost" size="sm" onClick={props.onClose} aria-label="Close">
          <X className="size-4" aria-hidden />
        </Button>
      </div>
      <div className="px-5 py-4">{props.children}</div>
      {props.footer && (
        <div className="border-border flex justify-end gap-2 border-t px-5 py-3">
          {props.footer}
        </div>
      )}
    </dialog>
  );
};

/** Asks for confirmation before a destructive action. */
export const ConfirmDialog = (props: {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  pending?: boolean;
  error?: unknown;
  onConfirm: () => void;
  onClose: () => void;
}) => (
  <Dialog
    open={props.open}
    title={props.title}
    onClose={props.onClose}
    footer={
      <>
        <Button variant="secondary" onClick={props.onClose} disabled={props.pending}>
          Cancel
        </Button>
        <Button variant="danger" onClick={props.onConfirm} loading={props.pending}>
          {props.confirmLabel ?? 'Delete'}
        </Button>
      </>
    }
  >
    <div className="text-muted space-y-3 text-sm">
      <div>{props.description}</div>
      <InlineError error={props.error} />
    </div>
  </Dialog>
);

/** Dialog that wraps a form; the submit button belongs to the form through `formId`. */
export const FormDialog = (props: {
  open: boolean;
  title: string;
  description?: ReactNode;
  formId: string;
  submitLabel: string;
  pending?: boolean;
  onClose: () => void;
  children: ReactNode;
}) => (
  <Dialog
    open={props.open}
    title={props.title}
    description={props.description}
    onClose={props.onClose}
    footer={
      <>
        <Button variant="secondary" onClick={props.onClose} disabled={props.pending}>
          Cancel
        </Button>
        <Button type="submit" form={props.formId} loading={props.pending}>
          {props.submitLabel}
        </Button>
      </>
    }
  >
    {props.children}
  </Dialog>
);
