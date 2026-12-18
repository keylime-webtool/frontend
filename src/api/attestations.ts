import apiClient from './client';
import type {
  AttestationFailure,
  AttestationFailuresParams,
  AttestationSummary,
  AttestationTimelinePoint,
  AttestationIncident,
  PaginatedResponse,
  StoredAttestationRecord,
} from '@/types';

export const attestationsApi = {
  /**
   * FR-024: failed attestation records stored by the backend (FR-087
   * observation loop), for the requested time range. This is the
   * drill-down data behind the "Failed Attestations" KPI.
   */
  list(timeRange?: string) {
    return apiClient.get<StoredAttestationRecord[]>('/attestations', {
      params: { range: timeRange },
    });
  },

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
   * FR-025/FR-112: the failure categorization list, one page at a time.
   * `result` composes with the FR-110 KPI-card filter; the backend
   * scopes items so the page beyond the last page is empty but still
   * reports correct totals.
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
