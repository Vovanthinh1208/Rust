import { CheckCircle2, XCircle } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { ToastContext, type ToastApi } from './toast-context';
import { cn } from '@/shared/utils/cn';

type ToastTone = 'success' | 'error';
type ToastMessage = { id: number; tone: ToastTone; text: string };
let nextToastId = 1;

export const ToastProvider = (props: { children: ReactNode }) => {
  const [messages, setMessages] = useState<ToastMessage[]>([]);

  const push = (tone: ToastTone, text: string) => {
    const id = nextToastId++;
    setMessages((current) => [...current, { id, tone, text }]);
    window.setTimeout(() => setMessages((current) => current.filter((m) => m.id !== id)), 4000);
  };
  const api: ToastApi = {
    success: (text) => push('success', text),
    error: (text) => push('error', text),
  };

  return (
    <ToastContext.Provider value={api}>
      {props.children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-80 flex-col gap-2"
      >
        {messages.map((message) => (
          <div
            key={message.id}
            role="status"
            className={cn(
              'pointer-events-auto flex items-start gap-2 rounded-lg border px-3 py-2 text-sm shadow-lg',
              message.tone === 'success'
                ? 'border-success-700/20 bg-success-50 text-success-700'
                : 'border-danger-600/20 bg-danger-50 text-danger-700',
            )}
          >
            {message.tone === 'success' ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
            ) : (
              <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            )}
            <span>{message.text}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};
