import type { BadgeVariant } from '@/components/common/StatusBadge';
import { normalizeAgentState, type AgentState } from './keylimeStates';

/**
 * Exhaustive presentational mapping for agent-state badges. Badge colors
 * are resolved here (not via the generic label map) so a future upstream
 * state fails to compile until it gets a variant — it can never silently
 * degrade to a misleading success/danger color.
 */
export const AGENT_STATE_VARIANTS: Record<AgentState, BadgeVariant> = {
  REGISTERED: 'info',
  START: 'info',
  SAVED: 'info',
  GET_QUOTE: 'success',
  GET_QUOTE_RETRY: 'warning',
  PROVIDE_V: 'success',
  PROVIDE_V_RETRY: 'warning',
  FAILED: 'danger',
  TERMINATED: 'neutral',
  INVALID_QUOTE: 'danger',
  TENANT_FAILED: 'danger',
  PASS: 'success',
  FAIL: 'danger',
  PENDING: 'warning',
  TIMEOUT: 'warning',
  UNKNOWN: 'neutral',
};

export function agentStateVariant(state: string): BadgeVariant {
  return AGENT_STATE_VARIANTS[normalizeAgentState(state)];
}
