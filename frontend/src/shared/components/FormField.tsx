import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '@/shared/utils/cn';

const controlClasses =
  'block w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink shadow-xs placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:bg-slate-100 aria-[invalid=true]:border-danger-600';

type FieldShellProps = {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
  children: ReactNode;
};

/** Label, control, hint, and error message, linked for screen readers. */
const FieldShell = (props: FieldShellProps) => (
  <div className="space-y-1.5">
    <label htmlFor={props.id} className="text-ink block text-sm font-medium">
      {props.label}
    </label>
    {props.children}
    {props.hint && !props.error && (
      <p id={`${props.id}-hint`} className="text-muted text-xs">
        {props.hint}
      </p>
    )}
    {props.error && (
      <p id={`${props.id}-error`} role="alert" className="text-danger-600 text-xs">
        {props.error}
      </p>
    )}
  </div>
);

const describedBy = (id: string, error?: string, hint?: ReactNode) =>
  error ? `${id}-error` : hint ? `${id}-hint` : undefined;

type CommonProps = { label: string; error?: string | undefined; hint?: ReactNode };

export const TextField = forwardRef<
  HTMLInputElement,
  CommonProps & InputHTMLAttributes<HTMLInputElement>
>(({ label, error, hint, className, id, ...rest }, ref) => {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  return (
    <FieldShell id={fieldId} label={label} error={error} hint={hint}>
      <input
        ref={ref}
        id={fieldId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, error, hint)}
        className={cn(controlClasses, className)}
        {...rest}
      />
    </FieldShell>
  );
});
TextField.displayName = 'TextField';

export const TextAreaField = forwardRef<
  HTMLTextAreaElement,
  CommonProps & TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ label, error, hint, className, id, ...rest }, ref) => {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  return (
    <FieldShell id={fieldId} label={label} error={error} hint={hint}>
      <textarea
        ref={ref}
        id={fieldId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, error, hint)}
        className={cn(controlClasses, 'min-h-28', className)}
        {...rest}
      />
    </FieldShell>
  );
});
TextAreaField.displayName = 'TextAreaField';

export const SelectField = forwardRef<
  HTMLSelectElement,
  CommonProps &
    SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string; label: string }[] }
>(({ label, error, hint, className, id, options, ...rest }, ref) => {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  return (
    <FieldShell id={fieldId} label={label} error={error} hint={hint}>
      <select
        ref={ref}
        id={fieldId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, error, hint)}
        className={cn(controlClasses, className)}
        {...rest}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </FieldShell>
  );
});
SelectField.displayName = 'SelectField';
