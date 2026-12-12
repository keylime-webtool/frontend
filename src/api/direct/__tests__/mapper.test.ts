import { describe, it, expect } from 'vitest';
import {
  mapVerifierAgent,
  mapVerifierAgentDict,
  mapRegistrarUuids,
  computeFleetKpis,
  fromEpochSeconds,
} from '../mapper';
import {
  operationalStateToName,
  agentStateLabel,
  type PullModeState,
} from '@/constants/keylimeStates';
import { ATTESTED_STATES } from '@/constants/agentStates';
import type { VerifierAgentRaw } from '../types';

const verifierAgent = (overrides: Partial<VerifierAgentRaw> = {}): VerifierAgentRaw => ({
  operational_state: 3,
  ip: '127.0.0.1',
  port: 9002,
  severity_level: null,
  last_event_id: null,
  last_successful_attestation: 1750000000,
  tpm_policy: '{"22": ["abc"], "mask": "0x408000"}',
  has_runtime_policy: 1,
  has_mb_refstate: 0,
  attestation_count: 42,
  verifier_id: 'default',
  ...overrides,
});

/** keylime/common/states.py: numeric value → canonical name → label → KPI bucket. */
const UPSTREAM_STATES: readonly {
  value: number;
  name: PullModeState;
  label: string;
  /**
   * `true` for ATTESTED_STATES members (the success-rate denominator).
   * Failed states stay in the attesting bucket — they are the numerator's
   * failures — while the transient START/SAVED and terminal TERMINATED
   * states are not attesting.
   */
  attesting: boolean;
}[] = [
  { value: 0, name: 'REGISTERED', label: 'Registered', attesting: true },
  { value: 1, name: 'START', label: 'Start', attesting: false },
  { value: 2, name: 'SAVED', label: 'Saved', attesting: false },
  { value: 3, name: 'GET_QUOTE', label: 'Get Quote', attesting: true },
  { value: 4, name: 'GET_QUOTE_RETRY', label: 'Get Quote (retry)', attesting: true },
  { value: 5, name: 'PROVIDE_V', label: 'Provide V', attesting: true },
  { value: 6, name: 'PROVIDE_V_RETRY', label: 'Provide V (retry)', attesting: true },
  { value: 7, name: 'FAILED', label: 'Failed', attesting: true },
  { value: 8, name: 'TERMINATED', label: 'Terminated', attesting: false },
  { value: 9, name: 'INVALID_QUOTE', label: 'Invalid Quote', attesting: true },
  { value: 10, name: 'TENANT_FAILED', label: 'Tenant Quote Failed', attesting: true },
];

describe('mapper', () => {
  it('maps the numeric operational_state to the app state name (states.py port)', () => {
    expect(operationalStateToName(0)).toBe('REGISTERED');
    expect(operationalStateToName(3)).toBe('GET_QUOTE');
    expect(operationalStateToName(7)).toBe('FAILED');
    expect(operationalStateToName(9)).toBe('INVALID_QUOTE');
    expect(operationalStateToName(10)).toBe('TENANT_FAILED');
    expect(operationalStateToName(99)).toBe('UNKNOWN');
  });

  describe('every upstream state flows numeric → name → label → KPI bucket (SDD 3.3.3)', () => {
    for (const upstream of UPSTREAM_STATES) {
      it(`${upstream.value} → ${upstream.name} (${upstream.label})`, () => {
        const row = mapVerifierAgent('agent-x', verifierAgent({ operational_state: upstream.value }));
        expect(row.operational_state).toBe(upstream.value);
        expect(row.state).toBe(upstream.name);
        expect(agentStateLabel(row.state)).toBe(upstream.label);
        expect(ATTESTED_STATES.has(row.state)).toBe(upstream.attesting);
      });
    }

    it('maps both retry states distinctly — never the legacy collapsed RETRY', () => {
      expect(mapVerifierAgent('a', verifierAgent({ operational_state: 4 })).state).toBe('GET_QUOTE_RETRY');
      expect(mapVerifierAgent('b', verifierAgent({ operational_state: 6 })).state).toBe('PROVIDE_V_RETRY');
    });
  });

  it('maps a verifier agent into the app row shape without fabricated fields', () => {
    const row = mapVerifierAgent('D432FBB3', verifierAgent());
    expect(row.id).toBe('D432FBB3');
    expect(row.state).toBe('GET_QUOTE');
    expect(row.ip).toBe('127.0.0.1');
    expect(row.port).toBe(9002);
    expect(row.has_runtime_policy).toBe(true);
    expect(row.has_mb_refstate).toBe(false);
    // No attestation_mode / failure_count fabrication.
    expect(row.attestation_mode).toBeUndefined();
    expect(row.failure_count).toBeUndefined();
  });

  it('converts epoch-seconds timestamps to ISO strings and keeps null when unset', () => {
    expect(fromEpochSeconds(1750000000)).toBe(new Date(1750000000 * 1000).toISOString());
    expect(fromEpochSeconds(0)).toBeNull();
    expect(fromEpochSeconds(null)).toBeNull();
    expect(mapVerifierAgent('id', verifierAgent({ last_successful_attestation: null })).last_attestation).toBeNull();
  });

  it('maps the UUID-keyed verifier agent dict into a row array (FR-104)', () => {
    const rows = mapVerifierAgentDict({
      'agent-one': verifierAgent({ operational_state: 3 }),
      'agent-two': verifierAgent({ operational_state: 7 }),
    });
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.id)).toEqual(['agent-one', 'agent-two']);
    expect(rows[1].state).toBe('FAILED');
  });

  it('maps the registrar results.uuids list, filtering non-string entries', () => {
    expect(mapRegistrarUuids({ uuids: ['a', 'b'] })).toEqual(['a', 'b']);
    expect(mapRegistrarUuids({ uuids: ['a', 42, null] })).toEqual(['a']);
    expect(mapRegistrarUuids({})).toEqual([]);
  });

  it('computes fleet KPIs with the backend fallback aggregation semantics (SDD 3.7.2)', () => {
    const rows = mapVerifierAgentDict({
      ok1: verifierAgent({ operational_state: 3 }),
      ok2: verifierAgent({ operational_state: 3 }),
      failed: verifierAgent({ operational_state: 7 }),
      invalid: verifierAgent({ operational_state: 9 }),
      registered: verifierAgent({ operational_state: 0 }),
      terminated: verifierAgent({ operational_state: 8 }),
    });
    const kpis = computeFleetKpis(rows);
    // ATTESTED_STATES excludes TERMINATED (never attested under the polling loop).
    expect(kpis.totalAgents).toBe(6);
    expect(kpis.attested).toBe(5);
    expect(kpis.failedCount).toBe(2);
    expect(kpis.timedOutCount).toBe(0);
    // (5 attested - 2 failed - 0 timeout) / 5 * 100 = 60%
    expect(kpis.successRate).toBe(60);
  });

  it('counts retrying agents as attesting with their base states (FR-104 KPI parity)', () => {
    const kpis = computeFleetKpis(mapVerifierAgentDict({
      quoting: verifierAgent({ operational_state: 3 }),
      quotingRetry: verifierAgent({ operational_state: 4 }),
      providing: verifierAgent({ operational_state: 5 }),
      providingRetry: verifierAgent({ operational_state: 6 }),
    }));
    expect(kpis.totalAgents).toBe(4);
    expect(kpis.attested).toBe(4);
    expect(kpis.failedCount).toBe(0);
    expect(kpis.timedOutCount).toBe(0);
    expect(kpis.successRate).toBe(100);
  });

  it('does not double-punish retries: they are attesting, never terminal failures', () => {
    const kpis = computeFleetKpis(mapVerifierAgentDict({
      retrying: verifierAgent({ operational_state: 4 }),
      failed: verifierAgent({ operational_state: 7 }),
    }));
    expect(kpis.attested).toBe(2);
    expect(kpis.failedCount).toBe(1);
    // (2 - 1) / 2 * 100 = 50%
    expect(kpis.successRate).toBe(50);
  });

  it('returns a null success rate when no agent has attested', () => {
    const rows = mapVerifierAgentDict({
      one: verifierAgent({ operational_state: 8 }),
      two: verifierAgent({ operational_state: 8 }),
    });
    const kpis = computeFleetKpis(rows);
    expect(kpis.attested).toBe(0);
    expect(kpis.successRate).toBeNull();
  });
});
