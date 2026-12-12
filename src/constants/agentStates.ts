import type { AgentState } from './keylimeStates';

/**
 * Agent states used to derive attestation KPIs client-side (FR-104).
 * Shared by the Direct Mode KPI computation and the Dashboard's fallback
 * aggregation so both use identical semantics.
 *
 * states.py semantics: GET_QUOTE_RETRY / PROVIDE_V_RETRY agents are
 * still under periodic integrity checking / V key transport — merely in
 * a retry loop due to connection issues. They keep attesting with their
 * base states and are NOT failures, so both retry states sit in the
 * attesting bucket (and therefore in the success-rate denominator).
 */
export const ATTESTED_STATES: ReadonlySet<AgentState> = new Set<AgentState>([
  'GET_QUOTE', 'GET_QUOTE_RETRY',
  'PROVIDE_V', 'PROVIDE_V_RETRY',
  'REGISTERED', 'PASS',
  'FAILED', 'INVALID_QUOTE', 'TENANT_FAILED', 'FAIL', 'TIMEOUT',
]);

/** Terminal attestation failures; an instance failure, not a retry loop. */
export const FAILED_STATES: ReadonlySet<AgentState> = new Set<AgentState>([
  'FAILED', 'INVALID_QUOTE', 'TENANT_FAILED', 'FAIL',
]);

/** Push-mode loss of response; unchanged by the retry-state alignment. */
export const TIMEOUT_STATES: ReadonlySet<AgentState> = new Set<AgentState>(['TIMEOUT']);
