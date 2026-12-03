import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { useAuth } from '@/hooks/useAuth';
import { useMarkNotificationRead } from '@/hooks/useMarkNotificationRead';
import { notificationsApi } from '@/api/notifications';
import type { KeylimeNotificationType, NotificationRecord } from '@/types';
import { NotificationList } from './NotificationList';
import './NotificationBell.css';

const NOTIFICATION_PAGE_SIZE = 50;
const BELL_GLYPH = '\u{1F514}';

const TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'All types' },
  { value: 'revocation', label: 'Revocation' },
  { value: 'comm_error', label: 'Agent unreachable' },
];

const SEVERITY_OPTIONS = [
  { value: '', label: 'All severities' },
  { value: 'critical', label: 'Critical' },
  { value: 'warning', label: 'Warning' },
  { value: 'info', label: 'Info' },
];

function isUnauthorizedError(error: unknown): boolean {
  return (error as AxiosError | null)?.response?.status === 401;
}

/** FR-096: unread means read_at is null (or absent). */
function isUnread(notification: NotificationRecord): boolean {
  return notification.read_at === null || notification.read_at === undefined;
}

export function NotificationBell() {
  const { canWrite } = useAuth();
  const [panelOpen, setPanelOpen] = useState(false);
  const [agentFilter, setAgentFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<KeylimeNotificationType | ''>('');
  const [severityFilter, setSeverityFilter] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  // The notifications endpoint is everyone-readable (anonymous included),
  // so the bell fetches regardless of the session state. A 401 means the
  // backend rejects anonymous access (strict mode) and the bell hides.
  const { data: recent, isError, error } = useQuery({
    queryKey: ['notifications', 'list', '', '', ''],
    queryFn: () => notificationsApi.list({ per_page: NOTIFICATION_PAGE_SIZE }),
    select: (res) => res.data,
  });

  const { data: filtered } = useQuery({
    queryKey: ['notifications', 'list', agentFilter, typeFilter, severityFilter],
    queryFn: () =>
      notificationsApi.list({
        agent_id: agentFilter || undefined,
        type: typeFilter || undefined,
        severity: severityFilter || undefined,
        per_page: NOTIFICATION_PAGE_SIZE,
      }),
    select: (res) => res.data,
    enabled: panelOpen,
  });

  const markRead = useMarkNotificationRead();
  // Mark-read is Operator+ (SR-003): the affordance is absent for the
  // Viewer role and for anonymous users.
  const handleMarkRead = canWrite()
    ? (notification: NotificationRecord) => markRead.mutate(notification.id)
    : undefined;

  useEffect(() => {
    if (!panelOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setPanelOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPanelOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [panelOpen]);

  const recentItems: NotificationRecord[] = recent?.items ?? [];
  const unreadCount = recentItems.filter(isUnread).length;
  const panelItems: NotificationRecord[] = filtered?.items ?? recentItems;

  const bellLabel = unreadCount > 0 ? `${unreadCount} unread notifications` : 'Notifications';

  if (isError && isUnauthorizedError(error)) {
    return null;
  }

  return (
    <div className="notification-bell" ref={containerRef}>
      <button
        className="topbar__notifications"
        aria-label={bellLabel}
        title={bellLabel}
        aria-expanded={panelOpen}
        onClick={() => setPanelOpen((open) => !open)}
      >
        {BELL_GLYPH}
        {unreadCount > 0 && (
          <span className="notification-bell__badge" aria-hidden="true">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {panelOpen && (
        <div className="notification-panel" role="dialog" aria-label="Notifications">
          <div className="notification-panel__header">
            <span className="notification-panel__title">Notifications</span>
            {unreadCount > 0 && (
              <span className="notification-panel__count">{unreadCount} unread</span>
            )}
          </div>
          <div className="notification-panel__filters">
            <input
              type="search"
              placeholder="Filter by agent"
              aria-label="Filter notifications by agent"
              value={agentFilter}
              onChange={(event) => setAgentFilter(event.target.value)}
            />
            <select
              aria-label="Filter notifications by type"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value as KeylimeNotificationType | '')}
            >
              {TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
            <select
              aria-label="Filter notifications by severity"
              value={severityFilter}
              onChange={(event) => setSeverityFilter(event.target.value)}
            >
              {SEVERITY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </div>
          <NotificationList
            notifications={panelItems}
            onMarkRead={handleMarkRead}
          />
        </div>
      )}
    </div>
  );
}
