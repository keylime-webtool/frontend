import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { StatusBadge } from '@/components/common/StatusBadge';
import { alertCenterPath, keylimeTypeLabel, notificationMessage } from '@/utils/notificationDisplay';
import type { NotificationRecord } from '@/types';
import { ToastContext } from './ToastContext';
import './ToastProvider.css';

const TOAST_AUTO_DISMISS_MS = 8000;

interface ToastEntry {
  id: string;
  notification: NotificationRecord;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((toastId: string) => {
    const timer = timersRef.current.get(toastId);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(toastId);
    }
    setToasts((current) => current.filter((toast) => toast.id !== toastId));
  }, []);

  const showToast = useCallback((notification: NotificationRecord) => {
    setToasts((current) => [...current, { id: notification.id, notification }]);
  }, []);

  useEffect(() => {
    for (const toast of toasts) {
      if (timersRef.current.has(toast.id)) continue;
      timersRef.current.set(
        toast.id,
        setTimeout(() => dismissToast(toast.id), TOAST_AUTO_DISMISS_MS),
      );
    }
  }, [toasts, dismissToast]);

  useEffect(() => () => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current.clear();
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </ToastContext.Provider>
  );
}

function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastEntry[];
  onDismiss: (toastId: string) => void;
}) {
  return createPortal(
    <div className="toast-viewport">
      {toasts.map((toast) => (
        <Toast key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>,
    document.body,
  );
}

function Toast({ toast, onDismiss }: { toast: ToastEntry; onDismiss: (toastId: string) => void }) {
  const navigate = useNavigate();
  const notification = toast.notification;
  const critical = notification.severity === 'critical';

  return (
    <div className={`toast toast--${notification.severity}`} role={critical ? 'alert' : 'status'}>
      <div
        className="toast__content"
        onClick={() => navigate(alertCenterPath(notification))}
      >
        <div className="toast__header">
          <StatusBadge label={notification.severity} />
          <span className="toast__type">{keylimeTypeLabel(notification.keylime_type)}</span>
          <span className="toast__agent">{notification.agent_id}</span>
        </div>
        <div className="toast__message">{notificationMessage(notification) || '--'}</div>
        <button
          className="toast__navigate"
          aria-label={`View notification ${notification.id} in Alert Center`}
        >
          View in Alert Center
        </button>
      </div>
      <button
        className="toast__dismiss"
        aria-label={`Dismiss notification ${notification.id}`}
        onClick={() => onDismiss(toast.id)}
      >
        &times;
      </button>
    </div>
  );
}
