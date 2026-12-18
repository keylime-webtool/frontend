import apiClient from './client';
import type {
  AttestationFailure,
  AttestationFailuresParams,
  AttestationSummary,
  AttestationTimelinePoint,
  AttestationIncident,
  PaginatedResponse,
} from '@/types';

export const attestationsApi = {
  summary(timeRange?: string) {
    return apiClient.get<AttestationSummary>('/attestations/summary', {
      params: { range: timeRange },
    });
  },

  timeline(timeRange?: string) {
    return apiClient.get<AttestationTimelinePoint[]>('/attestations/timeline', {
      params: { range: timeRange },
    });
  },

  /**
   * FR-114: the unified Failures list, one page at a time (FR-112).
   * `result` composes with the FR-110 KPI-card filter; the backend
   * scopes items and orders them newest-first, so the page beyond the
   * last page is empty but still reports correct totals.
   */
  failures(timeRange?: string, params?: AttestationFailuresParams) {
    return apiClient.get<PaginatedResponse<AttestationFailure>>('/attestations/failures', {
      params: { range: timeRange, ...params },
    });
  },

  incidents(timeRange?: string) {
    return apiClient.get<AttestationIncident[]>('/attestations/incidents', {
      params: { range: timeRange },
    });
  },

  rollbackPolicy(incidentId: string) {
    return apiClient.post('/attestations/rollback-policy', { incident_id: incidentId });
  },
};
