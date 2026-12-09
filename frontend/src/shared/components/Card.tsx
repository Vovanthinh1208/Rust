import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/shared/utils/cn';

export const Card = ({ className, ...rest }: HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn('rounded-card border-border bg-surface border shadow-xs', className)}
    {...rest}
  />
);

/** Card with a title row and an optional action area. */
export const SectionCard = (props: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) => (
  <Card className={props.className}>
    <div className="border-border flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
      <div>
        <h2 className="text-ink text-base font-semibold">{props.title}</h2>
        {props.description && <p className="text-muted mt-1 text-sm">{props.description}</p>}
      </div>
      {props.actions && <div className="flex items-center gap-2">{props.actions}</div>}
    </div>
    <div className="px-5 py-4">{props.children}</div>
  </Card>
);
