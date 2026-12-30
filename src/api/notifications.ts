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

  /**
   * SDD 3.4.3 BULK_PATH literal "read" before ":id" — sends exactly union, no injected all:false
   * Surfaces 400 for empty ids / both-neither / filter-without-all / unknown fields and 403 for Viewer
   */
  bulkMarkRead(payload: BulkMarkReadRequest) {
    return apiClient.put<BulkMarkReadResponse>('/alerts/notifications/read', payload);
  },
};
