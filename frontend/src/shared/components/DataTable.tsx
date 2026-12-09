import type { ReactNode } from 'react';
import { cn } from '@/shared/utils/cn';

export type DataTableColumn<Row> = {
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
  className?: string;
};

/** Responsive table: it scrolls horizontally on small screens. */
export const DataTable = <Row,>(props: {
  columns: DataTableColumn<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  caption: string;
}) => (
  <div className="rounded-card border-border bg-surface overflow-x-auto border">
    <table className="divide-border min-w-full divide-y text-sm">
      <caption className="sr-only">{props.caption}</caption>
      <thead className="bg-slate-50">
        <tr>
          {props.columns.map((column) => (
            <th
              key={column.key}
              scope="col"
              className={cn(
                'text-muted px-4 py-2.5 text-left text-xs font-semibold tracking-wide uppercase',
                column.className,
              )}
            >
              {column.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-border divide-y">
        {props.rows.map((row) => (
          <tr key={props.rowKey(row)} className="hover:bg-slate-50/70">
            {props.columns.map((column) => (
              <td key={column.key} className={cn('px-4 py-3 align-middle', column.className)}>
                {column.cell(row)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
