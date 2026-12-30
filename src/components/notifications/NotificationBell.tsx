/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { useAuth } from '@/hooks/useAuth';
import { useIsDirectMode } from '@/hooks/useConnectionMode';
import { useMarkNotificationRead } from '@/hooks/useMarkNotificationRead';
import { useBulkMarkNotificationRead } from '@/hooks/useBulkMarkNotificationRead';
import { notificationsApi } from '@/api/notifications';
import type { KeylimeNotificationType, NotificationRecord, NotificationFilter } from '@/types';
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

function isUnread(notification: NotificationRecord): boolean {
  return notification.read_at === null || notification.read_at === undefined;
}

export function NotificationBell() {
  const { canWrite } = useAuth();
  const isDirectMode = useIsDirectMode();
  const [panelOpen, setPanelOpen] = useState(false);
  const [agentFilter, setAgentFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<KeylimeNotificationType | ''>('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const containerRef = useRef<HTMLDivElement>(null);
  const headerCheckboxRef = useRef<HTMLInputElement>(null);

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

  const { data: unreadFiltered } = useQuery({
    queryKey: ['notifications', 'unread-total', agentFilter, typeFilter, severityFilter],
    queryFn: () =>
      notificationsApi.list({
        agent_id: agentFilter || undefined,
        type: typeFilter || undefined,
        severity: severityFilter || undefined,
        read: false,
        per_page: 1,
      }),
    select: (res) => res.data.total_items,
    enabled: panelOpen,
  });

  const markRead = useMarkNotificationRead();
  const bulkMarkRead = useBulkMarkNotificationRead((n) => {
    if (agentFilter && n.agent_id !== agentFilter) return false;
    if (typeFilter && n.keylime_type !== typeFilter) return false;
    if (severityFilter && n.severity !== severityFilter) return false;
    return true;
  });

  const viewerBlocked = !canWrite();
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

  useEffect(() => {
    setSelected(new Set());
  }, [agentFilter, typeFilter, severityFilter]);

  useEffect(() => {
    if (!panelOpen) setSelected(new Set());
  }, [panelOpen]);

  const recentItems: NotificationRecord[] = recent?.items ?? [];
  const unreadCount = recentItems.filter(isUnread).length;
  const panelItems: NotificationRecord[] = filtered?.items ?? recentItems;
  const unreadPanelItems = panelItems.filter(isUnread);
  const filteredUnreadTotal = unreadFiltered ?? unreadPanelItems.filter(isUnread).length;
  const selectedCount = selected.size;

  const headerChecked = filteredUnreadTotal > 0 && selectedCount === filteredUnreadTotal;
  const headerIndeterminate = selectedCount > 0 && selectedCount < filteredUnreadTotal;

  useEffect(() => {
    if (headerCheckboxRef.current) headerCheckboxRef.current.indeterminate = headerIndeterminate;
  }, [headerIndeterminate]);

  const bellLabel = unreadCount > 0 ? `${unreadCount} unread notifications` : 'Notifications';

  const currentFilter: NotificationFilter | undefined = useMemo(() => {
    if (!agentFilter && !typeFilter && !severityFilter) return undefined;
    return {
      ...(severityFilter ? { severity: severityFilter as NotificationFilter['severity'] } : {}),
      ...(typeFilter ? { keylime_type: typeFilter as NotificationFilter['keylime_type'] } : {}),
      ...(agentFilter ? { agent_id: agentFilter } : {}),
    };
  }, [agentFilter, typeFilter, severityFilter]);

  const handleToggleRow = (id: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleToggleAll = async (checked: boolean) => {
    if (!checked) {
      setSelected(new Set());
      return;
    }
    try {
      const res = await notificationsApi.list({
        agent_id: agentFilter || undefined,
        type: typeFilter || undefined,
        severity: severityFilter || undefined,
        read: false,
        per_page: filteredUnreadTotal || 100,
      });
      const ids = (res.data.items ?? []).filter(isUnread).map((n) => n.id);
      setSelected(new Set(ids));
    } catch {
      const ids = unreadPanelItems.map((n) => n.id);
      setSelected(new Set(ids));
    }
  };

  const handleMarkSelected = () => {
    if (selectedCount === 0) return;
    bulkMarkRead.mutate(
      { ids: Array.from(selected) },
      {
        onSuccess: () => setSelected(new Set()),
      },
    );
  };

  const handleMarkAll = () => {
    const payload = currentFilter ? { all: true as const, filter: currentFilter } : { all: true as const };
    bulkMarkRead.mutate(payload, {
      onSuccess: () => setSelected(new Set()),
    });
  };

  if (isDirectMode) return null;
  if (isError && isUnauthorizedError(error)) return null;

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

          {panelItems.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 16px', borderBottom: '1px solid var(--color-border)' }}>
              <input
                ref={headerCheckboxRef}
                type="checkbox"
                aria-label="Select all notifications"
                checked={headerChecked}
                onChange={(e) => void handleToggleAll(e.target.checked)}
                disabled={viewerBlocked}
                title={viewerBlocked ? 'Operator role required' : undefined}
              />
              <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                {selectedCount > 0 ? `${selectedCount} selected` : 'Select all'}
              </span>
              {viewerBlocked && <span style={{ fontSize: 11, color: 'var(--color-text-secondary)' }} title="Operator role required">Operator role required</span>}
            </div>
          )}

          <NotificationList
            notifications={panelItems}
            onMarkRead={handleMarkRead}
            selected={selected}
            onToggleSelect={canWrite() ? handleToggleRow : undefined}
          />

          {selectedCount > 0 && canWrite() && (
            <div role="toolbar" aria-live="polite" style={{ display: 'flex', gap: 8, padding: '8px 16px', borderTop: '1px solid var(--color-border)', background: 'var(--color-bg)' }}>
              <button
                type="button"
                onClick={handleMarkSelected}
                disabled={selectedCount === 0}
                style={{ padding: '6px 12px', fontSize: 12, border: '1px solid var(--alert-attestation-failure)', borderRadius: 'var(--radius-sm)', background: 'var(--alert-attestation-failure)', color: '#fff', cursor: 'pointer' }}
              >
                Mark selected as read ({selectedCount})
              </button>
              <button
                type="button"
                onClick={handleMarkAll}
                style={{ padding: '6px 12px', fontSize: 12, border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)', background: 'var(--color-surface)', color: 'var(--color-text)', cursor: 'pointer' }}
              >
                Mark all as read
              </button>
            </div>
          )}
          {selectedCount > 0 && viewerBlocked && (
            <div role="toolbar" aria-live="polite" style={{ padding: '8px 16px', borderTop: '1px solid var(--color-border)', fontSize: 12, color: 'var(--color-text-secondary)' }} title="Operator role required">
              Operator role required — bulk actions disabled
            </div>
          )}
        </div>
      )}
    </div>
  );
}
