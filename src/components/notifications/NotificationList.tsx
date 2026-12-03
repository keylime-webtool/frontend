import { NotificationRow } from './NotificationRow';
import type { NotificationRecord } from '@/types';
import './NotificationBell.css';

interface NotificationListProps {
  notifications: NotificationRecord[];
  onMarkRead?: (notification: NotificationRecord) => void;
}

export function NotificationList({ notifications, onMarkRead }: NotificationListProps) {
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
        <li key={notification.id}>
          <NotificationRow notification={notification} onMarkRead={onMarkRead} />
        </li>
      ))}
    </ul>
  );
}
