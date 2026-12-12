import type { AgentState } from '@/constants/keylimeStates';

/** Envelope every Keylime REST service wraps responses in. */
export interface KeylimeEnvelope<TResults> {
  code: number;
  status: string;
  results: TResults;
}

/**
 * Per-agent object returned by the Verifier inside `results`
 * (docs/rest_apis/2_1/verifier.rst, GET /agents/{agent_id}).
 */
export interface VerifierAgentRaw {
  operational_state: number;
  v?: string | null;
  ip?: string | null;
  port?: number | null;
  tpm_policy?: string | null;
  vtpm_policy?: string | null;
  meta_data?: string | null;
  has_mb_refstate?: number | null;
  has_runtime_policy?: number | null;
  accept_tpm_hash_algs?: string[] | null;
  accept_tpm_encryption_algs?: string[] | null;
  accept_tpm_signing_algs?: string[] | null;
  hash_alg?: string | null;
  enc_alg?: string | null;
  sign_alg?: string | null;
  verifier_id?: string | null;
  verifier_ip?: string | null;
  verifier_port?: number | null;
  severity_level?: number | null;
  last_event_id?: string | null;
  attestation_count?: number | null;
  last_received_quote?: number | null;
  last_successful_attestation?: number | null;
}

/** `GET /agents/{agent_id}` on the Registrar (docs/rest_apis/2_1/registrar.rst). */
export interface RegistrarAgentData {
  aik_tpm: string | null;
  ek_tpm: string | null;
  ekcert: string | null;
  mtls_cert: string | null;
  ip: string | null;
  port: number | null;
  regcount?: number | null;
}

/**
 * Verifier agent mapped to the app's row shape. Only carries fields the
 * direct APIs actually provide — no fabricated history, counts, or modes.
 */
export interface DirectAgentRow {
  id: string;
  ip: string;
  port: number | null;
  /** Canonical UPPERCASE state name (constants/keylimeStates). */
  state: AgentState;
  operational_state: number;
  /** ISO timestamp derived from the Verifier's epoch-seconds field. */
  last_attestation: string | null;
  severity_level: number | null;
  last_event_id: string | null;
  tpm_policy?: string | null;
  vtpm_policy?: string | null;
  has_runtime_policy?: boolean;
  has_mb_refstate?: boolean;
  attestation_count?: number | null;
  verifier_id?: string | null;
  [key: string]: unknown;
}

/** Body of POST /agents/{agent_id} on the Verifier (agent enrollment). */
export interface AgentEnrollmentPayload {
  v: string;
  cloudagent_ip: string;
  cloudagent_port: string;
  ak_tpm: string;
  mtls_cert: string;
  tpm_policy?: string;
  vtpm_policy?: string;
  runtime_policy?: string;
  mb_refstate?: string;
  ima_sign_verification_keys?: string[];
  metadata?: string;
  revocation_key?: string;
  accept_tpm_hash_algs?: string[];
  accept_tpm_encryption_algs?: string[];
  accept_tpm_signing_algs?: string[];
  supported_version?: string;
}
