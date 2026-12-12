import { useConnectionModeStore } from '@/store/connectionModeStore';
import { directRequest, joinServiceUrl } from './client';
import { mapVerifierAgent, mapVerifierAgentDict } from './mapper';
import type { AgentEnrollmentPayload, DirectAgentRow, VerifierAgentRaw } from './types';

/**
 * Upstream Keylime serves the Verifier REST API under /v{major}.x — there
 * is no /api prefix (keylime/web/verifier_server.py, docs/rest_apis/2_1).
 * The SRS writes `/api/v2.0/...`; upstream reality wins (noted for the
 * spec repository).
 */
const VERIFIER_API_PATH = '/v2.0';

function verifierUrl(path: string): string {
  return joinServiceUrl(useConnectionModeStore.getState().verifierUrl, `${VERIFIER_API_PATH}${path}`);
}

export const verifierApi = {
  /** GET /v2.0/agents — `results` is an object keyed by agent UUID. */
  async listAgents(): Promise<DirectAgentRow[]> {
    const results = await directRequest<Record<string, VerifierAgentRaw>>(verifierUrl('/agents'));
    return mapVerifierAgentDict(results ?? {});
  },

  async getAgent(agentId: string): Promise<DirectAgentRow> {
    const results = await directRequest<VerifierAgentRaw>(verifierUrl(`/agents/${agentId}`));
    return mapVerifierAgent(agentId, results ?? ({} as VerifierAgentRaw));
  },

  /** POST /v2.0/agents/{id} — full enrollment payload; `results` is empty. */
  addAgent(agentId: string, payload: AgentEnrollmentPayload): Promise<void> {
    return directRequest<void>(verifierUrl(`/agents/${agentId}`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  /** PUT /v2.0/agents/{id}/reactivate — resume periodic attestation. */
  reactivateAgent(agentId: string): Promise<void> {
    return directRequest(verifierUrl(`/agents/${agentId}/reactivate`), { method: 'PUT' });
  },

  /** PUT /v2.0/agents/{id}/stop — pause polling without deleting. */
  stopAgent(agentId: string): Promise<void> {
    return directRequest(verifierUrl(`/agents/${agentId}/stop`), { method: 'PUT' });
  },

  /** DELETE /v2.0/agents/{id} — terminate on the Verifier. */
  deleteAgent(agentId: string): Promise<void> {
    return directRequest(verifierUrl(`/agents/${agentId}`), { method: 'DELETE' });
  },
};
