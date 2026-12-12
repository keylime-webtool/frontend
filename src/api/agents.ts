import apiClient from './client';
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

  action(agentId: string, action: string) {
    return apiClient.post(`/agents/${agentId}/action`, { action });
  },

  bulkAction(agentIds: string[], action: string) {
    return apiClient.post('/agents/bulk-action', { agent_ids: agentIds, action });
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
