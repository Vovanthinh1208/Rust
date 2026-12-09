import { createContext, useContext } from 'react';

export type ToastApi = { success: (text: string) => void; error: (text: string) => void };

export const ToastContext = createContext<ToastApi | null>(null);

/** Shows short success or error messages. Requires ToastProvider. */
export const useToast = () => {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast must be used inside ToastProvider.');
  return api;
};
