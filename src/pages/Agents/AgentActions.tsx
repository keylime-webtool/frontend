import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  agentsApi,
  type AgentDeleteResult,
  type DeleteRegistrationResult,
  type RegistrationRemoval,
} from '@/api/agents';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useToasts } from '@/components/notifications/ToastContext';
import { useAuth } from '@/hooks/useAuth';
import { extractApiErrorMessage } from '@/utils/apiError';
import { RegistrationRemovalOption } from './RegistrationRemovalOption';

interface AgentActionsProps {
  agentId: string;
}

const RETRY_REGISTRAR_DELETION_LABEL = 'Retry Registrar deletion';

function deleteResultOf(response: unknown): AgentDeleteResult | undefined {
  return (response as { data?: AgentDeleteResult } | undefined)?.data;
}

function registrationResultOf(response: unknown): DeleteRegistrationResult | undefined {
  return (response as { data?: DeleteRegistrationResult } | undefined)?.data;
}

/**
 * FR-109: the Registrar step failed after the Verifier deletion
 * succeeded — the warning names the agent and its remaining
 * registration; the Verifier deletion is never rolled back.
 */
function registrarFailureMessageOf(agentId: string, result: AgentDeleteResult | undefined): string {
  const fallback = `The Keylime Registrar could not remove the registration for agent ${agentId}; the agent remains registered with the Registrar.`;
  return result?.warning?.message ?? fallback;
}

/**
 * FR-019/FR-109: per-agent actions in Backend Mode. Delete removes the
 * agent from the Keylime Verifier and is rendered ONLY for the Admin
 * role (the spec's acceptance scenario says it MUST NOT be rendered for
 * Operator — hidden, not disabled). The confirmation dialog offers the
 * optional chained Registrar registration removal (FR-109), unchecked
 * by default. Reactivate, Stop, Force Attest, View Quotes, and Export
 * are spec'd follow-ups.
 */
export function AgentActions({ agentId }: AgentActionsProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [removeRegistration, setRemoveRegistration] = useState(false);
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showAppToast } = useToasts();

  const retryRegistrarMutation = useMutation({
    // FR-109: the retry targets the Registrar deletion only — the
    // Verifier deletion already completed and is not rolled back.
    mutationFn: () => agentsApi.deleteRegistration(agentId),
    onSuccess: (response) => {
      const result = registrationResultOf(response);
      if (result?.registration === 'failed') {
        showAppToast({
          title: 'Registrar registration remains',
          message: `${registrarFailureMessageOf(agentId, result)} The agent must re-register with the Registrar before it can be re-attested.`,
          level: 'warning',
          action: { label: RETRY_REGISTRAR_DELETION_LABEL, onAction: () => retryRegistrarMutation.mutate() },
        });
        return;
      }
      showAppToast({
        title: 'Registrar registration removed',
        message: `The registration of agent ${agentId} was removed from the Keylime Registrar.`,
        level: 'success',
      });
    },
    onError: (error: unknown) => {
      showAppToast({
        title: 'Registrar registration remains',
        message: `Agent ${agentId} still has a Registrar registration: ${extractApiErrorMessage(error, 'The Registrar deletion could not be retried.')}`,
        level: 'warning',
        action: { label: RETRY_REGISTRAR_DELETION_LABEL, onAction: () => retryRegistrarMutation.mutate() },
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (chained: boolean) =>
      chained
        ? agentsApi.deleteAgent(agentId, { remove_registration: true })
        : agentsApi.deleteAgent(agentId),
    onSuccess: (response, chained) => {
      void queryClient.invalidateQueries({ queryKey: ['agents'] });
      void queryClient.invalidateQueries({ queryKey: ['agent', agentId] });
      setConfirmingDelete(false);
      announceDeleteOutcome(response, chained);
      navigate('/agents');
    },
    onError: (error: unknown) => {
      setConfirmingDelete(false);
      showAppToast({
        title: 'Delete failed',
        message: extractApiErrorMessage(error, 'The agent could not be deleted.'),
        level: 'error',
      });
    },
  });

  function announceDeleteOutcome(response: unknown, chained: boolean) {
    const result = deleteResultOf(response);
    const registration: RegistrationRemoval | undefined = chained ? result?.registration : undefined;

    if (registration === 'failed') {
      showAppToast({
        title: 'Registrar registration remains',
        message: `Agent ${agentId} was deleted from the Keylime Verifier, but its Registrar registration remains. ${registrarFailureMessageOf(agentId, result)} The agent must re-register with the Registrar before it can be re-attested.`,
        level: 'warning',
        action: { label: RETRY_REGISTRAR_DELETION_LABEL, onAction: () => retryRegistrarMutation.mutate() },
      });
      return;
    }
    if (chained && !registration) {
      // The backend did not report the chained step (pre-FR-109 build):
      // never claim a removal the backend has not confirmed.
      showAppToast({
        title: 'Registrar deletion not confirmed',
        message: `Agent ${agentId} was removed from the Keylime Verifier, but the backend did not report the outcome of the Registrar registration removal — the registration may still exist. Check that the backend supports chained delete (FR-109).`,
        level: 'warning',
      });
      return;
    }
    showAppToast({
      title: 'Agent deleted',
      message: registration === 'removed' || registration === 'no_registration'
        ? `Agent ${agentId} was removed from the Keylime Verifier and its registration was removed from the Registrar.`
        : `Agent ${agentId} was removed from the Keylime Verifier.`,
      level: 'success',
    });
  }

  function openDeleteDialog() {
    // FR-109: the chained option is never pre-checked.
    setRemoveRegistration(false);
    setConfirmingDelete(true);
  }

  // FR-019: hide (do not disable) Delete for non-Admin roles.
  if (!isAdmin()) return null;

  return (
    <div className="section" style={{ marginBottom: '20px' }}>
      <h2 className="section__title">Agent Actions</h2>
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={openDeleteDialog}
          disabled={deleteMutation.isPending}
          style={buttonStyle(true)}
        >
          {deleteMutation.isPending ? 'Deleting...' : 'Delete'}
        </button>
      </div>
      {confirmingDelete && (
        <ConfirmDialog
          title="Delete agent?"
          message={
            <>
              This permanently removes agent{' '}
              <strong style={{ fontFamily: 'monospace' }}>{agentId}</strong> from the
              Keylime Verifier and stops attestation for it. The agent disappears from
              the fleet. This action is <strong>irreversible</strong>.
            </>
          }
          confirmLabel="Delete"
          destructive
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={() => deleteMutation.mutate(removeRegistration)}
        >
          <RegistrationRemovalOption checked={removeRegistration} onChange={setRemoveRegistration} />
        </ConfirmDialog>
      )}
    </div>
  );
}

function buttonStyle(destructive: boolean): React.CSSProperties {
  return {
    padding: '8px 16px',
    fontSize: '14px',
    fontWeight: 500,
    border: 'none',
    borderRadius: 'var(--radius-sm)',
    background: destructive ? 'var(--color-danger, #ea4335)' : 'var(--color-primary)',
    color: 'white',
    cursor: 'pointer',
  };
}
