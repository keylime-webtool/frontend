/**
 * Frontend port of keylime/common/states.py: maps the numeric
 * `operational_state` returned by the Verifier REST API to the uppercase
 * state names used across the dashboard (StatusBadge, state filters, charts).
 */
export const OPERATIONAL_STATE_NAMES: Record<number, string> = {
  0: 'REGISTERED',
  1: 'START',
  2: 'SAVED',
  3: 'GET_QUOTE',
  4: 'GET_QUOTE_RETRY',
  5: 'PROVIDE_V',
  6: 'PROVIDE_V_RETRY',
  7: 'FAILED',
  8: 'TERMINATED',
  9: 'INVALID_QUOTE',
  10: 'TENANT_FAILED',
};

export const UNKNOWN_AGENT_STATE = 'UNKNOWN';

export function operationalStateToName(state: number): string {
  return OPERATIONAL_STATE_NAMES[state] ?? UNKNOWN_AGENT_STATE;
}
