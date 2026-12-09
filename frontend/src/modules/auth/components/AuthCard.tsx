import type { ReactNode } from 'react';
import { Card } from '@/shared/components';

export const AuthCard = (props: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) => (
  <Card className="w-full max-w-md p-6 sm:p-8">
    <h1 className="text-ink text-xl font-semibold">{props.title}</h1>
    {props.description && <p className="text-muted mt-1 text-sm">{props.description}</p>}
    <div className="mt-6">{props.children}</div>
    {props.footer && (
      <div className="border-border text-muted mt-6 border-t pt-4 text-sm">{props.footer}</div>
    )}
  </Card>
);

/** Confirmation shown after a request the API accepts without revealing whether the email exists. */
export const CheckEmailNotice = (props: { children: ReactNode }) => (
  <p role="status" className="bg-success-50 text-success-700 rounded-lg px-3 py-3 text-sm">
    {props.children}
  </p>
);
