import apiClient from './client';
import type { Alert, AlertSummary, PaginatedResponse } from '@/types';

export const alertsApi = {
  list(params?: { severity?: string; state?: string; type?: string; page?: number; page_size?: number }) {
    const { page = 1, page_size = 5, ...filters } = params ?? {};
    // FR-117 sends `page_size`, but the deployed handler still reads
    // `per_page` (default 25); FR-118 renames it backend-side, after
    // which this mapping collapses to passing `page_size` through.
    // The explicit defaults keep every request single-page (FR-117).
    return apiClient.get<PaginatedResponse<Alert>>('/alerts', {
      params: { ...filters, page, per_page: page_size },
    });
  },

  summary(params?: { severity?: string; state?: string; type?: string }) {
    return apiClient.get<AlertSummary>('/alerts/summary', {
      params: { ...params },
    });
  },

  get(alertId: string) {
    return apiClient.get<Alert>(`/alerts/${alertId}`);
  },

  acknowledge(alertId: string) {
    return apiClient.post(`/alerts/${alertId}/acknowledge`);
  },

  investigate(alertId: string, assignedTo?: string) {
    return apiClient.post(`/alerts/${alertId}/investigate`, { assigned_to: assignedTo });
  },

  resolve(alertId: string, resolution?: string) {
    return apiClient.post(`/alerts/${alertId}/resolve`, { resolution });
  },

  dismiss(alertId: string) {
    return apiClient.post(`/alerts/${alertId}/dismiss`);
  },

  escalate(alertId: string) {
    return apiClient.post(`/alerts/${alertId}/escalate`);
  },
};
