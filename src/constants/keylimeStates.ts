/**
 * Single source of truth for the agent state vocabulary, ported from
 * keylime/common/states.py (authoritative; SDD 3.3.3).
 *
 * Canonical representation: the UPPERCASE names emitted by
 * `OPERATIONAL_STATE_NAMES` — Direct Mode verifier data, every fixture,
 * KPI bucket, filter option, and color key already speak them. Adding an
 * upstream state without updating every exhaustive `Record` below is a
 * compile error, never a silent "UNKNOWN" badge.
 */

export const PULL_MODE_STATES = [
  'REGISTERED', 'START', 'SAVED',
  'GET_QUOTE', 'GET_QUOTE_RETRY',
  'PROVIDE_V', 'PROVIDE_V_RETRY',
  'FAILED', 'TERMINATED', 'INVALID_QUOTE', 'TENANT_FAILED',
] as const;

/** Push-mode states served by the dashboard backend for v3 agents (SDD 3.3.3). */
export const PUSH_MODE_STATES = ['PASS', 'FAIL', 'PENDING', 'TIMEOUT'] as const;

export type PullModeState = (typeof PULL_MODE_STATES)[number];
export type PushModeState = (typeof PUSH_MODE_STATES)[number];

export const UNKNOWN_AGENT_STATE = 'UNKNOWN';
export type AgentState = PullModeState | PushModeState | typeof UNKNOWN_AGENT_STATE;

const ALL_STATES: ReadonlySet<string> = new Set<string>([...PULL_MODE_STATES, ...PUSH_MODE_STATES]);

/** Numeric `operational_state` → canonical state name (states.py VALID_STATES). */
export const OPERATIONAL_STATE_NAMES: Record<number, PullModeState> = {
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

export function operationalStateToName(state: number): AgentState {
  return OPERATIONAL_STATE_NAMES[state] ?? UNKNOWN_AGENT_STATE;
}

/**
 * Human-readable rendering of every state (states.py
 * STATE_REPRESENTATIONS plus the SDD 3.3.3 push-mode table). Exhaustive
 * over the union: a new state fails to compile until it gets a label.
 */
export const AGENT_STATE_LABELS: Record<AgentState, string> = {
  REGISTERED: 'Registered',
  START: 'Start',
  SAVED: 'Saved',
  GET_QUOTE: 'Get Quote',
  GET_QUOTE_RETRY: 'Get Quote (retry)',
  PROVIDE_V: 'Provide V',
  PROVIDE_V_RETRY: 'Provide V (retry)',
  FAILED: 'Failed',
  TERMINATED: 'Terminated',
  INVALID_QUOTE: 'Invalid Quote',
  TENANT_FAILED: 'Tenant Quote Failed',
  PASS: 'Pass',
  FAIL: 'Fail',
  PENDING: 'Pending',
  TIMEOUT: 'Timeout',
  UNKNOWN: 'Unknown',
};

export function agentStateLabel(state: string): string {
  return AGENT_STATE_LABELS[normalizeAgentState(state)];
}

/**
 * SDD 3.3.3 state-filter rule: retry states group under their base
 * states, and the transient START/SAVED states are rendered but never
 * filterable (they map to no option).
 */
export const FILTER_OPTION_BY_STATE: Record<PullModeState, PullModeState | null> = {
  REGISTERED: 'REGISTERED',
  START: null,
  SAVED: null,
  GET_QUOTE: 'GET_QUOTE',
  GET_QUOTE_RETRY: 'GET_QUOTE',
  PROVIDE_V: 'PROVIDE_V',
  PROVIDE_V_RETRY: 'PROVIDE_V',
  FAILED: 'FAILED',
  TERMINATED: 'TERMINATED',
  INVALID_QUOTE: 'INVALID_QUOTE',
  TENANT_FAILED: 'TENANT_FAILED',
};

/** The pull-mode filter options available in the fleet state filter. */
export const STATE_FILTER_OPTIONS: readonly { value: PullModeState; label: string }[] = (
  ['REGISTERED', 'GET_QUOTE', 'PROVIDE_V', 'FAILED', 'TERMINATED', 'INVALID_QUOTE', 'TENANT_FAILED'] as const
).map((value) => ({ value, label: AGENT_STATE_LABELS[value] }));

/**
 * Grouped filter match (SDD 3.3.3): a row matches the requested option
 * when its state maps to that option — selecting GET_QUOTE also matches
 * GET_QUOTE_RETRY, PROVIDE_V also matches PROVIDE_V_RETRY. An explicit
 * mapping, deliberately not substring matching.
 */
export function stateMatchesFilter(state: string, option: string): boolean {
  if (!option) return true;
  const requested = normalizeAgentState(option);
  if (requested === UNKNOWN_AGENT_STATE) return false;
  const canonical = normalizeAgentState(state);
  if (isPullModeState(canonical)) {
    return FILTER_OPTION_BY_STATE[canonical] === requested;
  }
  return canonical === requested;
}

function isPullModeState(state: string): state is PullModeState {
  return (PULL_MODE_STATES as readonly string[]).includes(state);
}

/**
 * Canonicalizes any observed state value to the union.
 *
 * Standard-mode compatibility boundary: the dashboard backend model used
 * lowercase names and collapsed both retry states into a single
 * 'RETRY' value. Lowercase members round-trip through `toUpperCase()`;
 * the collapsed 'RETRY' alias maps lossily to GET_QUOTE_RETRY until the
 * backend gains the full upstream enumeration (backend follow-up).
 */
export function normalizeAgentState(value: unknown): AgentState {
  if (typeof value !== 'string') return UNKNOWN_AGENT_STATE;
  const canonical = value.trim().toUpperCase();
  if (ALL_STATES.has(canonical)) return canonical as AgentState;
  if (canonical === 'RETRY') return 'GET_QUOTE_RETRY';
  return UNKNOWN_AGENT_STATE;
}
