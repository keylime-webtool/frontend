import apiClient from './client';
import type {
  AttestationFailure,
  AttestationFailuresParams,
  AttestationSummary,
  AttestationTimelinePoint,
  AttestationIncident,
  Incident,
  IncidentListParams,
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

  /**
   * FR-122: paginated correlated incident list, sole source for the
   * Attestation Analytics incident view (FR-121). No unbounded fetch.
   * Server orders by created_at DESC, id ASC; validation and caps
   * mirror FR-112 (page/page_size <1 → 400, page_size capped 100).
   */
  listIncidents(params?: IncidentListParams) {
    return apiClient.get<PaginatedResponse<Incident>>('/attestations/incidents', {
      params,
    });
  },

  rollbackPolicy(incidentId: string) {
    return apiClient.post('/attestations/rollback-policy', { incident_id: incidentId });
  },
};
