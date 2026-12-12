import { describe, it, expect } from 'vitest';
import {
  mapVerifierAgent,
  mapVerifierAgentDict,
  mapRegistrarUuids,
  computeFleetKpis,
  fromEpochSeconds,
} from '../mapper';
import { operationalStateToName } from '@/constants/keylimeStates';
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

describe('mapper', () => {
  it('maps the numeric operational_state to the app state name (states.py port)', () => {
    expect(operationalStateToName(0)).toBe('REGISTERED');
    expect(operationalStateToName(3)).toBe('GET_QUOTE');
    expect(operationalStateToName(7)).toBe('FAILED');
    expect(operationalStateToName(9)).toBe('INVALID_QUOTE');
    expect(operationalStateToName(10)).toBe('TENANT_FAILED');
    expect(operationalStateToName(99)).toBe('UNKNOWN');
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
