export type AttestationResult = 'pass' | 'fail';

export type FailureType =
  | 'quote_invalid'
  | 'policy_violation'
  | 'evidence_chain_broken'
  | 'boot_violation'
  | 'timeout'
  | 'pcr_mismatch'
  | 'clock_skew'
  | 'unknown';

export interface VerificationStage {
  stage: string;
  status: AttestationResult;
  duration_ms: number;
}

export interface Attestation {
  agent_id: string;
  timestamp: string;
  result: AttestationResult;
  failure_type?: FailureType;
  failure_reason?: string;
  latency_ms: number;
  verification_pipeline_stages: VerificationStage[];
}

export interface AttestationSummary {
  total_successful: number;
  total_failed: number;
  total_timed_out: number;
  average_latency_ms: number;
  success_rate: number;
}

/**
 * FR-025 failure types as serialized by the backend
 * (`#[serde(rename_all = "SCREAMING_SNAKE_CASE")]` on the Rust enum).
 */
export type StoredFailureType =
  | 'QUOTE_INVALID'
  | 'POLICY_VIOLATION'
  | 'EVIDENCE_CHAIN_BROKEN'
  | 'BOOT_VIOLATION'
  | 'TIMEOUT'
  | 'PCR_MISMATCH'
  | 'CLOCK_SKEW'
  | 'UNKNOWN';

/**
 * FR-024/FR-087: an attestation record stored by the backend's
 * observation loop (`attestation_results` table). `GET /api/attestations`
 * returns the unsuccessful records within the requested range — both
 * genuine failures and timeouts, differentiated by `failure_type`
 * (mirroring `query_counts`: failed = success=0 AND failure_type !=
 * 'TIMEOUT'; timed_out = failure_type = 'TIMEOUT').
 */
export interface StoredAttestationRecord {
  id: string;
  agent_id: string;
  timestamp: string;
  success: boolean;
  failure_type?: StoredFailureType | null;
  failure_reason?: string | null;
  latency_ms: number;
  verifier_id: string;
}

export interface AttestationTimelinePoint {
  hour: string;
  successful: number;
  failed: number;
  timed_out: number;
}

export interface FailureCategoryCount {
  type: FailureType;
  count: number;
  percentage: number;
}

export interface AttestationIncident {
  id: string;
  affected_agents: string[];
  failure_type: FailureType;
  root_cause_suggestion: string;
  first_seen: string;
  last_seen: string;
  count: number;
}
