import apiClient from './client';
import type {
  BulkMarkReadRequest,
  BulkMarkReadResponse,
  NotificationListParams,
  NotificationRecord,
  PaginatedResponse,
} from '@/types';

export const notificationsApi = {
  list(params?: NotificationListParams) {
    return apiClient.get<PaginatedResponse<NotificationRecord>>('/alerts/notifications', {
      params,
      // Everyone-RBAC endpoint: an anonymous 401 (strict-mode backend)
      // hides the feature rather than redirecting to login.
      skipAuthRedirect: true,
    });
  },

  markRead(notificationId: string) {
    return apiClient.put<NotificationRecord>(`/alerts/notifications/${notificationId}/read`);
  },

  bulkMarkRead(payload: BulkMarkReadRequest) {
    return apiClient.put<BulkMarkReadResponse>('/alerts/notifications/read', payload);
  },
};
