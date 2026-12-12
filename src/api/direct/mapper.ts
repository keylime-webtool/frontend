import { operationalStateToName } from '@/constants/keylimeStates';
import { ATTESTED_STATES, FAILED_STATES, TIMEOUT_STATES } from '@/constants/agentStates';
import type { DirectAgentRow, VerifierAgentRaw } from './types';

/**
 * FR-104: maps raw Verifier objects into the application row shape.
 * `GET /agents` returns `results` as an object keyed by agent UUID;
 * `GET /agents/{id}` returns the same object shape inside `results`.
 */
export function mapVerifierAgent(agentId: string, raw: VerifierAgentRaw): DirectAgentRow {
  return {
    id: agentId,
    ip: raw.ip ?? '',
    port: raw.port ?? null,
    state: operationalStateToName(raw.operational_state),
    operational_state: raw.operational_state,
    last_attestation: fromEpochSeconds(raw.last_successful_attestation),
    severity_level: raw.severity_level ?? null,
    last_event_id: raw.last_event_id ?? null,
    tpm_policy: raw.tpm_policy ?? null,
    vtpm_policy: raw.vtpm_policy ?? null,
    has_runtime_policy: Boolean(raw.has_runtime_policy),
    has_mb_refstate: Boolean(raw.has_mb_refstate),
    attestation_count: raw.attestation_count ?? null,
    verifier_id: raw.verifier_id ?? null,
  };
}

export function mapVerifierAgentDict(results: Record<string, VerifierAgentRaw>): DirectAgentRow[] {
  return Object.entries(results).map(([agentId, raw]) => mapVerifierAgent(agentId, raw));
}

/** Registrar `GET /agents` answers `results: { uuids: [...] }` (a list of UUIDs). */
export function mapRegistrarUuids(results: { uuids?: unknown }): string[] {
  return Array.isArray(results.uuids) ? results.uuids.filter((id): id is string => typeof id === 'string') : [];
}

/** Keylime returns epoch seconds (0 or null when no quote was received). */
export function fromEpochSeconds(value: number | null | undefined): string | null {
  if (typeof value !== 'number' || value <= 0) return null;
  return new Date(value * 1000).toISOString();
}

export interface FleetKpis {
  totalAgents: number;
  attested: number;
  successRate: number | null;
  failedCount: number;
  timedOutCount: number;
}

/**
 * FR-104: KPI cards are computed in the browser from the Verifier agent
 * list, using the exact aggregation semantics of the Dashboard's backend
 * fallback computation (SDD 3.7.2). Rows carry canonical `AgentState`
 * values (constants/keylimeStates.ts), so bucket membership is direct.
 */
export function computeFleetKpis(rows: DirectAgentRow[]): FleetKpis {
  const attested = rows.filter((row) => ATTESTED_STATES.has(row.state));
  const failedCount = attested.filter((row) => FAILED_STATES.has(row.state)).length;
  const timedOutCount = attested.filter((row) => TIMEOUT_STATES.has(row.state)).length;
  return {
    totalAgents: rows.length,
    attested: attested.length,
    successRate: attested.length === 0
      ? null
      : ((attested.length - failedCount - timedOutCount) / attested.length) * 100,
    failedCount,
    timedOutCount,
  };
}
