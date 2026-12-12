/**
 * Agent states used to derive attestation KPIs client-side. Shared by the
 * Direct Mode KPI computation (FR-104) and the Dashboard's fallback
 * aggregation so both use identical semantics.
 */
export const FAILED_STATES = new Set([
  'FAILED', 'INVALID_QUOTE', 'TENANT_FAILED', 'FAIL',
]);

export const TIMEOUT_STATES = new Set(['TIMEOUT']);

export const ATTESTED_STATES = new Set([
  'GET_QUOTE', 'PROVIDE_V', 'REGISTERED', 'PASS',
  'FAILED', 'INVALID_QUOTE', 'TENANT_FAILED', 'FAIL', 'TIMEOUT',
]);
