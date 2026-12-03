import { Link } from 'react-router';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useFormatTimestamp } from '@/store/visualizationStore';
import { keylimeTypeLabel, notificationMessage } from '@/utils/notificationDisplay';
import type { NotificationRecord } from '@/types';
import './NotificationBell.css';

interface NotificationRowProps {
  notification: NotificationRecord;
  onMarkRead?: (notification: NotificationRecord) => void;
}

export function NotificationRow({ notification, onMarkRead }: NotificationRowProps) {
  const fmtTs = useFormatTimestamp();
  const canMarkRead = !notification.read_at && Boolean(onMarkRead);

  const handleActivate = () => onMarkRead?.(notification);

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleActivate();
    }
  };

  return (
    <div
      className={`notification-row${notification.read_at ? '' : ' notification-row--unread'}`}
      role={canMarkRead ? 'button' : undefined}
      tabIndex={canMarkRead ? 0 : undefined}
      aria-label={canMarkRead ? `Mark notification ${notification.id} as read` : undefined}
      onClick={canMarkRead ? handleActivate : undefined}
      onKeyDown={canMarkRead ? handleKeyDown : undefined}
    >
      <div className="notification-row__header">
        <StatusBadge label={notification.severity} />
        <span className="notification-row__type">{keylimeTypeLabel(notification.keylime_type)}</span>
        <span className="notification-row__time">{fmtTs(notification.event_time)}</span>
      </div>
      <div className="notification-row__message">{notificationMessage(notification) || '--'}</div>
      <div className="notification-row__meta">
        <Link
          to={`/agents/${notification.agent_id}`}
          className="notification-row__agent"
          onClick={(event) => event.stopPropagation()}
        >
          {notification.agent_id}
        </Link>
        {notification.event_id && (
          <span className="notification-row__event">{notification.event_id}</span>
        )}
      </div>
      <div className="notification-row__received">Received {fmtTs(notification.received_at)}</div>
    </div>
  );
}
