import { NotificationRow } from './NotificationRow';
import type { NotificationRecord } from '@/types';
import './NotificationBell.css';

interface NotificationListProps {
  notifications: NotificationRecord[];
  onMarkRead?: (notification: NotificationRecord) => void;
  selected?: Set<string>;
  onToggleSelect?: (id: string, checked: boolean) => void;
}

export function NotificationList({ notifications, onMarkRead, selected, onToggleSelect }: NotificationListProps) {
  if (notifications.length === 0) {
    return (
      <div className="placeholder">
        <div className="placeholder__icon">&#x1F514;</div>
        <div className="placeholder__text">No new notifications</div>
      </div>
    );
  }

  return (
    <ul className="notification-list">
      {notifications.map((notification) => (
        <li key={notification.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
          {onToggleSelect && (
            <input
              type="checkbox"
              aria-label={`Select notification ${notification.id}`}
              checked={selected?.has(notification.id) ?? false}
              onChange={(e) => onToggleSelect(notification.id, e.target.checked)}
              disabled={Boolean(notification.read_at)}
              style={{ marginTop: 16 }}
            />
          )}
          <div style={{ flex: 1 }}>
            <NotificationRow notification={notification} onMarkRead={onMarkRead} />
          </div>
        </li>
      ))}
    </ul>
  );
}
