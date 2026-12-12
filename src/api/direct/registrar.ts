import { useConnectionModeStore } from '@/store/connectionModeStore';
import { directRequest, joinServiceUrl } from './client';
import { mapRegistrarUuids } from './mapper';
import type { RegistrarAgentData } from './types';

/** The Registrar REST API lives directly under /v2.0 (no /api prefix). */
const REGISTRAR_API_PATH = '/v2.0';

function registrarUrl(path: string): string {
  return joinServiceUrl(useConnectionModeStore.getState().registrarUrl, `${REGISTRAR_API_PATH}${path}`);
}

export const registrarApi = {
  /** GET /v2.0/agents — `results: { "uuids": [...] }`. */
  async listAgents(): Promise<string[]> {
    const results = await directRequest<{ uuids?: unknown }>(registrarUrl('/agents'));
    return mapRegistrarUuids(results ?? {});
  },

  /** GET /v2.0/agents/{id} — registration identity data. */
  async getAgent(agentId: string): Promise<RegistrarAgentData> {
    const results = await directRequest<RegistrarAgentData>(registrarUrl(`/agents/${agentId}`));
    return results;
  },

  /** DELETE /v2.0/agents/{id} — remove the registration record. */
  deleteAgent(agentId: string): Promise<void> {
    return directRequest(registrarUrl(`/agents/${agentId}`), { method: 'DELETE' });
  },
};
