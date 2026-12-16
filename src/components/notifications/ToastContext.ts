import { createContext, useContext } from 'react';
import type { NotificationRecord } from '@/types';

export type AppToastLevel = 'success' | 'error';

/**
 * Simple application-level toast (API success/failure feedback).
 * Unlike Keylime notification toasts, it has no Alert Center
 * counterpart and does not navigate anywhere.
 */
export interface AppToast {
  title: string;
  message: string;
  level: AppToastLevel;
}

export interface ToastContextValue {
  showToast: (notification: NotificationRecord) => void;
  showAppToast: (toast: AppToast) => void;
}

export const ToastContext = createContext<ToastContextValue | null>(null);

export function useToasts(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToasts must be used within a ToastProvider');
  }
  return context;
}
