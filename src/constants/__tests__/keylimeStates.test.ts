import { describe, it, expect, expectTypeOf } from 'vitest';
import {
  PULL_MODE_STATES,
  PUSH_MODE_STATES,
  OPERATIONAL_STATE_NAMES,
  UNKNOWN_AGENT_STATE,
  operationalStateToName,
  AGENT_STATE_LABELS,
  agentStateLabel,
  FILTER_OPTION_BY_STATE,
  STATE_FILTER_OPTIONS,
  stateMatchesFilter,
  normalizeAgentState,
  type AgentState,
  type PullModeState,
  type PushModeState,
} from '../keylimeStates';
import { ATTESTED_STATES, FAILED_STATES, TIMEOUT_STATES } from '../agentStates';
import { AGENT_STATE_VARIANTS, agentStateVariant } from '../agentStateVariants';

/** keylime/common/states.py — VALID_STATES and STATE_REPRESENTATIONS. */
const UPSTREAM_STATES: readonly {
  value: number;
  name: PullModeState;
  label: string;
  bucket: 'attesting' | 'failed' | 'terminal' | 'transient';
  filterOption: PullModeState | null;
  variant: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
}[] = [
  { value: 0, name: 'REGISTERED', label: 'Registered', bucket: 'attesting', filterOption: 'REGISTERED', variant: 'info' },
  { value: 1, name: 'START', label: 'Start', bucket: 'transient', filterOption: null, variant: 'info' },
  { value: 2, name: 'SAVED', label: 'Saved', bucket: 'transient', filterOption: null, variant: 'info' },
  { value: 3, name: 'GET_QUOTE', label: 'Get Quote', bucket: 'attesting', filterOption: 'GET_QUOTE', variant: 'success' },
  { value: 4, name: 'GET_QUOTE_RETRY', label: 'Get Quote (retry)', bucket: 'attesting', filterOption: 'GET_QUOTE', variant: 'warning' },
  { value: 5, name: 'PROVIDE_V', label: 'Provide V', bucket: 'attesting', filterOption: 'PROVIDE_V', variant: 'success' },
  { value: 6, name: 'PROVIDE_V_RETRY', label: 'Provide V (retry)', bucket: 'attesting', filterOption: 'PROVIDE_V', variant: 'warning' },
  { value: 7, name: 'FAILED', label: 'Failed', bucket: 'failed', filterOption: 'FAILED', variant: 'danger' },
  { value: 8, name: 'TERMINATED', label: 'Terminated', bucket: 'terminal', filterOption: 'TERMINATED', variant: 'neutral' },
  { value: 9, name: 'INVALID_QUOTE', label: 'Invalid Quote', bucket: 'failed', filterOption: 'INVALID_QUOTE', variant: 'danger' },
  { value: 10, name: 'TENANT_FAILED', label: 'Tenant Quote Failed', bucket: 'failed', filterOption: 'TENANT_FAILED', variant: 'danger' },
];

describe('keylimeStates — the single source of truth', () => {
  it('enumerates exactly the 11 upstream pull-mode states and the 4 push-mode states', () => {
    expect(PULL_MODE_STATES).toHaveLength(11);
    expect(PUSH_MODE_STATES).toEqual(['PASS', 'FAIL', 'PENDING', 'TIMEOUT']);
  });

  it('contains no generic collapsed retry value anywhere in the vocabulary', () => {
    expect([...PULL_MODE_STATES] as string[]).not.toContain('RETRY');
    expect(Object.values(OPERATIONAL_STATE_NAMES) as string[]).not.toContain('RETRY');
    expect(STATE_FILTER_OPTIONS.map((option) => option.value) as string[]).not.toContain('RETRY');
  });

  // Compile-time exhaustiveness: every exhaustive Record below fails to
  // compile when the union grows, so a new upstream state can never
  // silently fall through to UNKNOWN (vitest expectTypeOf is checked by
  // `tsc -b` during `npm run build`).
  it('ties the type-level vocabulary to the runtime tables', () => {
    expectTypeOf<AgentState>().toEqualTypeOf<PullModeState | PushModeState | 'UNKNOWN'>();
    expectTypeOf(AGENT_STATE_LABELS).toEqualTypeOf<Record<AgentState, string>>();
    expectTypeOf(AGENT_STATE_VARIANTS).toEqualTypeOf<Record<AgentState, ReturnType<typeof agentStateVariant>>>();
    expectTypeOf(FILTER_OPTION_BY_STATE).toEqualTypeOf<Record<PullModeState, PullModeState | null>>();
    expectTypeOf(ATTESTED_STATES).toEqualTypeOf<ReadonlySet<AgentState>>();
  });

  describe('upstream flow: numeric → name → label → filter → KPI bucket → badge', () => {
    for (const upstream of UPSTREAM_STATES) {
      it(`${upstream.value} → ${upstream.name}`, () => {
        // numeric → canonical name (never UNKNOWN for the 11 VALID_STATES)
        expect(operationalStateToName(upstream.value)).toBe(upstream.name);
        expect(OPERATIONAL_STATE_NAMES[upstream.value]).toBe(upstream.name);

        // name → human label (states.py STATE_REPRESENTATIONS)
        expect(agentStateLabel(upstream.name)).toBe(upstream.label);

        // name → grouped filter option (SDD 3.3.3)
        expect(FILTER_OPTION_BY_STATE[upstream.name]).toBe(upstream.filterOption);

        // name → KPI bucket
        if (upstream.bucket === 'attesting') {
          expect(ATTESTED_STATES.has(upstream.name)).toBe(true);
          expect(FAILED_STATES.has(upstream.name)).toBe(false);
        } else if (upstream.bucket === 'failed') {
          expect(ATTESTED_STATES.has(upstream.name)).toBe(true);
          expect(FAILED_STATES.has(upstream.name)).toBe(true);
        } else {
          expect(ATTESTED_STATES.has(upstream.name)).toBe(false);
          expect(FAILED_STATES.has(upstream.name)).toBe(false);
        }
        expect(TIMEOUT_STATES.has(upstream.name)).toBe(false);

        // name → badge variant (never a misleading fallback)
        expect(agentStateVariant(upstream.name)).toBe(upstream.variant);
      });
    }
  });

  it('falls back to UNKNOWN only outside the upstream enumeration', () => {
    expect(operationalStateToName(11)).toBe(UNKNOWN_AGENT_STATE);
    expect(operationalStateToName(-1)).toBe(UNKNOWN_AGENT_STATE);
    expect(agentStateLabel('SOMETHING_ELSE')).toBe('Unknown');
  });
});

describe('stateMatchesFilter — SDD 3.3.3 grouped match', () => {
  it('GET_QUOTE groups its retry state (and vice versa never)', () => {
    expect(stateMatchesFilter('GET_QUOTE', 'GET_QUOTE')).toBe(true);
    expect(stateMatchesFilter('GET_QUOTE_RETRY', 'GET_QUOTE')).toBe(true);
    expect(stateMatchesFilter('GET_QUOTE', 'GET_QUOTE_RETRY')).toBe(false);
  });

  it('PROVIDE_V groups its retry state', () => {
    expect(stateMatchesFilter('PROVIDE_V_RETRY', 'PROVIDE_V')).toBe(true);
    expect(stateMatchesFilter('PROVIDE_V', 'PROVIDE_V')).toBe(true);
  });

  it('does not group across base states', () => {
    expect(stateMatchesFilter('PROVIDE_V_RETRY', 'GET_QUOTE')).toBe(false);
    expect(stateMatchesFilter('GET_QUOTE_RETRY', 'PROVIDE_V')).toBe(false);
    expect(stateMatchesFilter('FAILED', 'GET_QUOTE')).toBe(false);
  });

  it('START/SAVED are displayed but never filterable', () => {
    expect(FILTER_OPTION_BY_STATE.START).toBeNull();
    expect(FILTER_OPTION_BY_STATE.SAVED).toBeNull();
    expect(stateMatchesFilter('START', 'GET_QUOTE')).toBe(false);
    expect(stateMatchesFilter('SAVED', 'GET_QUOTE')).toBe(false);
    expect(agentStateLabel('START')).toBe('Start');
    expect(agentStateLabel('SAVED')).toBe('Saved');
  });

  it('keeps push-mode states exact (no cross-mode grouping)', () => {
    expect(stateMatchesFilter('PASS', 'PASS')).toBe(true);
    expect(stateMatchesFilter('TIMEOUT', 'TIMEOUT')).toBe(true);
    expect(stateMatchesFilter('TIMEOUT', 'GET_QUOTE')).toBe(false);
    expect(stateMatchesFilter('PASS', 'GET_QUOTE')).toBe(false);
  });

  it('exposes exactly the 7 grouped pull-mode options (no RETRY option)', () => {
    const values = STATE_FILTER_OPTIONS.map((option) => option.value);
    expect(values).toEqual([
      'REGISTERED', 'GET_QUOTE', 'PROVIDE_V',
      'FAILED', 'TERMINATED', 'INVALID_QUOTE', 'TENANT_FAILED',
    ]);
    expect(values as string[]).not.toContain('RETRY');
    expect(values as string[]).not.toContain('START');
    expect(values as string[]).not.toContain('SAVED');
  });

  it('treats an empty filter as match-all and junk options as match-none', () => {
    expect(stateMatchesFilter('GET_QUOTE', '')).toBe(true);
    expect(stateMatchesFilter('GET_QUOTE', 'NOT_A_STATE')).toBe(false);
  });
});

describe('normalizeAgentState — standard-mode compatibility boundary', () => {
  it('keeps canonical values as-is', () => {
    for (const upstream of UPSTREAM_STATES) {
      expect(normalizeAgentState(upstream.name)).toBe(upstream.name);
    }
    expect(normalizeAgentState('PASS')).toBe('PASS');
  });

  it('canonicalizes the legacy lowercase names', () => {
    expect(normalizeAgentState('get_quote')).toBe('GET_QUOTE');
    expect(normalizeAgentState('failed')).toBe('FAILED');
    expect(normalizeAgentState('timeout')).toBe('TIMEOUT');
  });

  it('maps the legacy collapsed retry label to GET_QUOTE_RETRY (documented lossy alias)', () => {
    expect(normalizeAgentState('RETRY')).toBe('GET_QUOTE_RETRY');
    expect(normalizeAgentState('retry')).toBe('GET_QUOTE_RETRY');
    // …and the consequence: legacy retry rows still match the Get Quote filter.
    expect(stateMatchesFilter('RETRY', 'GET_QUOTE')).toBe(true);
  });

  it('maps junk and non-string values to UNKNOWN', () => {
    expect(normalizeAgentState('gibberish')).toBe(UNKNOWN_AGENT_STATE);
    expect(normalizeAgentState(undefined)).toBe(UNKNOWN_AGENT_STATE);
    expect(normalizeAgentState(42)).toBe(UNKNOWN_AGENT_STATE);
  });
});
