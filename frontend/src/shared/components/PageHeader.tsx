import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

export type BreadcrumbItem = { label: string; to?: string };

export const Breadcrumb = (props: { items: BreadcrumbItem[] }) => (
  <nav aria-label="Breadcrumb">
    <ol className="text-muted flex flex-wrap items-center gap-1 text-sm">
      {props.items.map((item, index) => (
        <li key={`${item.label}-${index}`} className="flex items-center gap-1">
          {index > 0 && <ChevronRight className="size-3.5" aria-hidden />}
          {item.to ? (
            <Link to={item.to} className="hover:text-ink">
              {item.label}
            </Link>
          ) : (
            <span aria-current="page" className="text-ink">
              {item.label}
            </span>
          )}
        </li>
      ))}
    </ol>
  </nav>
);

export const PageHeader = (props: {
  title: string;
  description?: ReactNode;
  breadcrumb?: BreadcrumbItem[];
  actions?: ReactNode;
}) => (
  <header className="mb-6 space-y-2">
    {props.breadcrumb && <Breadcrumb items={props.breadcrumb} />}
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-ink truncate text-2xl font-semibold tracking-tight">{props.title}</h1>
        {props.description && <p className="text-muted mt-1 text-sm">{props.description}</p>}
      </div>
      {props.actions && <div className="flex flex-wrap items-center gap-2">{props.actions}</div>}
    </div>
  </header>
);
