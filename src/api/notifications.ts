import apiClient from './client';
import type { NotificationListParams, NotificationRecord, PaginatedResponse } from '@/types';

export const notificationsApi = {
  list(params?: NotificationListParams) {
    return apiClient.get<PaginatedResponse<NotificationRecord>>('/alerts/notifications', { params });
  },

  markRead(notificationId: string) {
    return apiClient.put<NotificationRecord>(`/alerts/notifications/${notificationId}/read`);
  },
};
