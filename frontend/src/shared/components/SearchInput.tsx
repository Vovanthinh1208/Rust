import { Search } from 'lucide-react';

export const SearchInput = (props: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label: string;
}) => (
  <div className="relative w-full max-w-sm">
    <Search
      className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
      aria-hidden
    />
    <input
      type="search"
      aria-label={props.label}
      value={props.value}
      placeholder={props.placeholder ?? 'Search…'}
      onChange={(event) => props.onChange(event.target.value)}
      className="border-border bg-surface focus:border-brand-500 focus:ring-brand-100 h-10 w-full rounded-lg border pr-3 pl-9 text-sm focus:ring-2 focus:outline-none"
    />
  </div>
);

/** Row of filter controls above a list. */
export const FilterBar = (props: { children: React.ReactNode }) => (
  <div className="mb-4 flex flex-wrap items-center gap-3">{props.children}</div>
);
