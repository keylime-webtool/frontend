import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { StatusBadge } from '@/components/common/StatusBadge';
import { alertCenterPath, keylimeTypeLabel, notificationMessage } from '@/utils/notificationDisplay';
import type { NotificationRecord } from '@/types';
import { ToastContext, type AppToast } from './ToastContext';
import './ToastProvider.css';

const TOAST_AUTO_DISMISS_MS = 8000;

type ToastEntry =
  | { id: string; kind: 'notification'; notification: NotificationRecord }
  | { id: string; kind: 'app'; appToast: AppToast };

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const appToastIdRef = useRef(0);

  const dismissToast = useCallback((toastId: string) => {
    const timer = timersRef.current.get(toastId);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(toastId);
    }
    setToasts((current) => current.filter((toast) => toast.id !== toastId));
  }, []);

  const showToast = useCallback((notification: NotificationRecord) => {
    setToasts((current) => [...current, { id: notification.id, kind: 'notification', notification }]);
  }, []);

  const showAppToast = useCallback((appToast: AppToast) => {
    appToastIdRef.current += 1;
    const id = `app-toast-${appToastIdRef.current}`;
    setToasts((current) => [...current, { id, kind: 'app', appToast }]);
  }, []);

  useEffect(() => {
    for (const toast of toasts) {
      if (timersRef.current.has(toast.id)) continue;
      // FR-109: a toast carrying an action (retry affordance) never
      // auto-dismisses — the user must be able to reach the action.
      if (toast.kind === 'app' && toast.appToast.action) continue;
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
    <ToastContext.Provider value={{ showToast, showAppToast }}>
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
      {toasts.map((toast) =>
        toast.kind === 'notification' ? (
          <NotificationToast
            key={toast.id}
            notification={toast.notification}
            onDismiss={() => onDismiss(toast.id)}
          />
        ) : (
          <AppToastCard
            key={toast.id}
            toastId={toast.id}
            toast={toast.appToast}
            onDismiss={() => onDismiss(toast.id)}
          />
        ),
      )}
    </div>,
    document.body,
  );
}

function NotificationToast({
  notification,
  onDismiss,
}: {
  notification: NotificationRecord;
  onDismiss: () => void;
}) {
  const navigate = useNavigate();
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
        onClick={onDismiss}
      >
        &times;
      </button>
    </div>
  );
}

function AppToastCard({
  toast,
  toastId,
  onDismiss,
}: {
  toast: AppToast;
  toastId: string;
  onDismiss: () => void;
}) {
  return (
    <div
      className={`toast toast--app toast--${toast.level}`}
      role={toast.level === 'success' ? 'status' : 'alert'}
    >
      <div className="toast__content">
        <div className="toast__title">{toast.title}</div>
        <div className="toast__message">{toast.message}</div>
        {toast.action && (
          <button
            className="toast__navigate"
            onClick={() => {
              toast.action?.onAction();
              onDismiss();
            }}
          >
            {toast.action.label}
          </button>
        )}
      </div>
      <button
        className="toast__dismiss"
        aria-label={`Dismiss ${toast.level} toast ${toastId}`}
        onClick={onDismiss}
      >
        &times;
      </button>
    </div>
  );
}
