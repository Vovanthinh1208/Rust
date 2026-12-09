import { cn } from '@/shared/utils/cn';

/** Small group of mutually exclusive options, for list filters. */
export const SegmentedControl = <Value extends string>(props: {
  label: string;
  value: Value;
  options: { value: Value; label: string }[];
  onChange: (value: Value) => void;
}) => (
  <div
    role="radiogroup"
    aria-label={props.label}
    className="border-border bg-surface inline-flex rounded-lg border p-0.5"
  >
    {props.options.map((option) => (
      <button
        key={option.value}
        type="button"
        role="radio"
        aria-checked={props.value === option.value}
        onClick={() => props.onChange(option.value)}
        className={cn(
          'rounded-md px-3 py-1.5 text-sm font-medium',
          props.value === option.value ? 'bg-brand-50 text-brand-700' : 'text-muted hover:text-ink',
        )}
      >
        {option.label}
      </button>
    ))}
  </div>
);
