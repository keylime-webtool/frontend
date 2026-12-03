import type { KeylimeNotificationType, NotificationRecord } from '@/types';

const KEYLIME_TYPE_LABELS: Record<KeylimeNotificationType, string> = {
  revocation: 'Revocation',
  comm_error: 'Agent unreachable',
};

export function keylimeTypeLabel(type: KeylimeNotificationType): string {
  return KEYLIME_TYPE_LABELS[type] ?? type;
}

// RFC 5424 syslog severity levels, as reported by Keylime severity_level.
const SYSLOG_SEVERITY_LABELS = [
  'emergency', 'alert', 'critical', 'error', 'warning', 'notice', 'informational', 'debug',
];

export function keylimeSeverityLabel(level: number | null | undefined): string | null {
  if (level == null) return null;
  return SYSLOG_SEVERITY_LABELS[level] ?? `level ${level}`;
}

export function notificationMessage(notification: NotificationRecord): string {
  const message = notification.context?.message;
  if (typeof message === 'string') return message;
  return notification.meta_data ?? '';
}

export function alertCenterPath(notification: NotificationRecord): string {
  const params = new URLSearchParams({ severity: notification.severity });
  if (notification.keylime_type === 'comm_error') {
    params.set('type', 'agent_unresponsive');
  }
  return `/alerts?${params.toString()}`;
}
