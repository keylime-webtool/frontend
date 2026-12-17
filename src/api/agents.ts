import apiClient from './client';
import type { AxiosResponse } from 'axios';
import { normalizeAgentState } from '@/constants/keylimeStates';
import type { Agent, AgentListParams, Certificate, ImaLogResponse, BootLogResponse, PaginatedResponse } from '@/types';
import type { AttestationTimelinePoint } from '@/types';

/**
 * Standard-mode compatibility boundary (single point for the whole app):
 * every agent row entering from the dashboard backend passes through
 * here, so downstream consumers only ever see canonical `AgentState`
 * values (constants/keylimeStates.ts). Handles the legacy collapsed
 * 'RETRY' alias and lowercase names once, at the edge.
 */
function canonicalizeAgent<T extends { state?: unknown }>(agent: T): T {
  return { ...agent, state: normalizeAgentState(agent.state) };
}

function canonicalizeAgentResponse<T extends { data: unknown }>(response: T): T {
  const { data } = response;
  if (Array.isArray(data)) {
    return { ...response, data: (data as { state?: unknown }[]).map(canonicalizeAgent) };
  }
  if (data != null && typeof data === 'object' && Array.isArray((data as { items?: unknown }).items)) {
    const paginated = data as { items: { state?: unknown }[] };
    return { ...response, data: { ...data, items: paginated.items.map(canonicalizeAgent) } };
  }
  if (data != null && typeof data === 'object' && 'state' in data) {
    return { ...response, data: canonicalizeAgent(data as { state?: unknown }) };
  }
  return response;
}

/** FR-019 agent actions accepted by the backend action endpoints. */
export type AgentActionName = 'reactivate' | 'stop' | 'delete';

/**
 * FR-016 bulk actions accepted by POST /agents/bulk. Reassign Policy and
 * Export are spec'd follow-ups and not implemented yet.
 */
export type AgentBulkActionName = 'reactivate' | 'stop' | 'delete';

/**
 * FR-109: request flag for the chained Registrar registration removal.
 * Omitted from the request body when unchecked, so the default stays
 * Verifier-only (upstream `keylime_tenant -c delete` semantics).
 */
export interface ChainedDeleteOptions {
  remove_registration: boolean;
}

/**
 * FR-109: Registrar-chaining outcome reported by the backend
 * (`RegistrationRemoval`, snake_case). `no_registration` is the
 * Registrar-404 idempotent success; `failed` means the Verifier
 * deletion succeeded but the registration remains — never rolled back.
 */
export type RegistrationRemoval = 'not_requested' | 'removed' | 'no_registration' | 'failed';

/**
 * FR-109: warning payload the backend attaches when the Registrar
 * registration removal failed after the Verifier deletion succeeded.
 */
export interface DeleteWarning {
  agent_id: string;
  message: string;
}

/** FR-109: response of POST /agents/:id/actions/delete. */
export interface AgentDeleteResult {
  verifier_deleted?: boolean;
  registration?: RegistrationRemoval;
  warning?: DeleteWarning | null;
}

/** FR-109: response of POST /agents/:id/actions/delete-registration. */
export interface DeleteRegistrationResult {
  registration?: RegistrationRemoval;
  warning?: DeleteWarning | null;
}

/** FR-109: per-agent Registrar registration removal failure. */
export interface RegistrarRemovalFailure {
  agent_id: string;
  reason: string;
}

/** FR-109: Registrar-chaining summary of a bulk delete. */
export interface BulkRegistrationRemoval {
  requested: boolean;
  succeeded: number;
  failed: number;
  failures: RegistrarRemovalFailure[];
}

/** FR-016/FR-109: bulk-action response. */
export interface BulkActionResult {
  action: string;
  total: number;
  succeeded: number;
  failed: number;
  registration?: BulkRegistrationRemoval;
}

export const agentsApi = {
  list(params?: AgentListParams) {
    return apiClient
      .get<PaginatedResponse<Agent>>('/agents', { params })
      .then(canonicalizeAgentResponse);
  },

  get(agentId: string) {
    return apiClient
      .get<Agent>(`/agents/${agentId}`)
      .then(canonicalizeAgentResponse);
  },

  search(q: string) {
    return apiClient
      .get<Agent[]>('/agents/search', { params: { q } })
      .then(canonicalizeAgentResponse);
  },

  action(agentId: string, action: AgentActionName) {
    return apiClient.post(`/agents/${agentId}/actions/${action}`);
  },

  /**
   * FR-019/FR-109: removes the agent from the Keylime Verifier. This is a
   * POST against the actions path, not a DELETE verb — the backend records
   * dashboard-initiated deletes so fleet reconciliation does not flag
   * them as external removals (FR-101). With `remove_registration` set,
   * the backend chains the Registrar registration deletion after the
   * Verifier deletion (never transactional — see AgentDeleteResult).
   */
  deleteAgent(agentId: string, opts?: ChainedDeleteOptions): Promise<AxiosResponse<AgentDeleteResult>> {
    if (opts?.remove_registration) {
      return apiClient.post<AgentDeleteResult>(`/agents/${agentId}/actions/delete`, {
        remove_registration: true,
      });
    }
    return apiClient.post<AgentDeleteResult>(`/agents/${agentId}/actions/delete`);
  },

  /**
   * FR-016/FR-109: bulk operation. `remove_registration` applies to the
   * entire selection and is only sent when explicitly requested.
   */
  bulkAction(
    agentIds: string[],
    action: AgentBulkActionName,
    opts?: ChainedDeleteOptions,
  ): Promise<AxiosResponse<BulkActionResult>> {
    const body: { agent_ids: string[]; action: AgentBulkActionName; remove_registration?: boolean } = {
      agent_ids: agentIds,
      action,
    };
    if (opts?.remove_registration) body.remove_registration = true;
    return apiClient.post<BulkActionResult>('/agents/bulk', body);
  },

  /**
   * FR-109 retry affordance: re-issues ONLY the Registrar registration
   * deletion. The normal delete endpoint cannot retry the chained step
   * because the Verifier deletion already completed (the agent is gone
   * from the Verifier, so a repeated Verifier delete would fail).
   */
  deleteRegistration(agentId: string): Promise<AxiosResponse<DeleteRegistrationResult>> {
    return apiClient.post<DeleteRegistrationResult>(`/agents/${agentId}/actions/delete-registration`);
  },

  timeline(agentId: string) {
    return apiClient.get<AttestationTimelinePoint[]>(`/agents/${agentId}/timeline`);
  },

  imaLog(agentId: string, params?: { search?: string }) {
    return apiClient.get<ImaLogResponse>(`/agents/${agentId}/ima-log`, { params });
  },

  bootLog(agentId: string) {
    return apiClient.get<BootLogResponse>(`/agents/${agentId}/boot-log`);
  },

  certificates(agentId: string) {
    return apiClient.get<Certificate[]>(`/agents/${agentId}/certificates`);
  },

  raw(agentId: string, source?: 'backend' | 'registrar' | 'verifier') {
    const path = source ? `/agents/${agentId}/raw/${source}` : `/agents/${agentId}/raw`;
    return apiClient.get(path);
  },
};
