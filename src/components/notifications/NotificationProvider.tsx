import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { useIsDirectMode } from '@/hooks/useConnectionMode';
import { useWebSocket } from '@/hooks/useWebSocket';
import { useWebSocketConnectionStore } from '@/store/wsConnectionStore';
import { useToasts } from './ToastContext';
import type { NotificationRecord } from '@/types';

const NOTIFICATIONS_CHANNEL = 'notifications';
const NOTIFICATION_CREATED = 'notification.created';
const TOAST_DEDUP_WINDOW_MS = 10_000;

/**
 * FR-100: subscribes to the backend `notifications` WebSocket channel and
 * reacts to `notification.created` events by refreshing every
 * ['notifications'] query (bell badge, panel, agent history) without
 * polling, and by showing a toast for critical notifications. Duplicate
 * records arriving within a short window (same dedup_key) are coalesced
 * into a single toast.
 */
export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const { showToast } = useToasts();
  const { isAuthenticated } = useAuth();
  // NFR-021 / FR-104: WebSocket channels are backend-only; Direct Mode
  // relies exclusively on polling, so the socket must never connect.
  const isDirectMode = useIsDirectMode();
  const recentToastKeysRef = useRef<Map<string, number>>(new Map());
  const setWsConnected = useWebSocketConnectionStore((state) => state.setConnected);
  const wsEnabled = isAuthenticated && !isDirectMode;

  const { connected } = useWebSocket({
    channel: NOTIFICATIONS_CHANNEL,
    enabled: wsEnabled,
    onMessage: (data) => {
      const notification = asNotificationCreated(data);
      if (notification) {
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
        if (notification.severity === 'critical' && !wasToastShownRecently(notification.dedup_key, recentToastKeysRef.current)) {
          showToast(notification);
        }
        return;
      }
      const type = (data as { type?: string })?.type;
      if (type && String(type).includes('unread')) {
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
      }
    },
  });

  // Publish socket state for the connectivity banner; `null` when no
  // socket is expected (anonymous or Direct Mode) so the banner only
  // reports genuinely disconnected sockets.
  useEffect(() => {
    setWsConnected(wsEnabled ? connected : null);
  }, [wsEnabled, connected, setWsConnected]);

  return <>{children}</>;
}

function asNotificationCreated(data: unknown): NotificationRecord | null {
  if (typeof data !== 'object' || data === null) return null;
  const { type, data: record } = data as { type?: unknown; data?: unknown };
  if (type !== NOTIFICATION_CREATED) return null;
  if (typeof record !== 'object' || record === null) return null;
  if (typeof (record as { id?: unknown }).id !== 'string') return null;
  return record as NotificationRecord;
}

function wasToastShownRecently(dedupKey: string | undefined, recent: Map<string, number>): boolean {
  if (!dedupKey) return false;
  const now = Date.now();
  const lastShownAt = recent.get(dedupKey);
  recent.set(dedupKey, now);
  return lastShownAt != null && now - lastShownAt < TOAST_DEDUP_WINDOW_MS;
}
