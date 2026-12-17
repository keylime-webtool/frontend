import apiClient from './client';
import type {
  AttestationSummary,
  AttestationTimelinePoint,
  FailureCategoryCount,
  AttestationIncident,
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

  failures(timeRange?: string) {
    return apiClient.get<FailureCategoryCount[]>('/attestations/failures', {
      params: { range: timeRange },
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
