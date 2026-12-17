import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { registrarApi } from '@/api/direct/registrar';
import { asDirectApiError } from '@/api/direct/client';
import { useInvalidateDirectQueries } from '@/api/direct/hooks';
import { verifierApi } from '@/api/direct/verifier';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { RegistrationRemovalOption } from './RegistrationRemovalOption';

type DestructiveAction = 'delete-agent' | 'delete-registrar';
type PendingAction = DestructiveAction | null;

interface DirectAgentActionsProps {
  agentId: string;
}

/** FR-109: outcome of the chained Direct Mode delete. */
interface ChainedDeleteResult {
  registrationRemoved: boolean;
  registrarError: Error | null;
}

const STATUS_STYLE: React.CSSProperties = { fontSize: '13px', marginTop: '10px' };
const RETRY_REGISTRAR_DELETION_LABEL = 'Retry Registrar deletion';

/**
 * FR-109: deletes the registration treating a Registrar 404 as an
 * idempotent success (no warning — the registration is already gone).
 */
async function deleteRegistrationToleratingNotFound(agentId: string): Promise<void> {
  try {
    await registrarApi.deleteAgent(agentId);
  } catch (error) {
    if (asDirectApiError(error)?.code !== 404) throw error;
  }
}

/**
 * FR-105/FR-109: management operations Keylime natively supports, issued
 * directly against the Verifier and Registrar. RBAC, the audit trail,
 * and the two-person rule are backend capabilities that do not exist in
 * this mode (SR-032), so destructive actions demand an explicit
 * confirmation dialog and a visible hint about the missing safeguards.
 * "Delete agent" chains the optional Registrar registration removal
 * (FR-109): Verifier first, Registrar second, never in parallel and
 * never transactional.
 */
export function DirectAgentActions({ agentId }: DirectAgentActionsProps) {
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [removeRegistration, setRemoveRegistration] = useState(false);
  const [actionStatus, setActionStatus] = useState('');
  const [actionError, setActionError] = useState('');
  const [registrarWarning, setRegistrarWarning] = useState('');
  const invalidateDirectQueries = useInvalidateDirectQueries();

  const deleteAgentMutation = useMutation({
    mutationFn: async (chained: boolean): Promise<ChainedDeleteResult> => {
      // FR-109: the Verifier deletion always runs first; the Registrar
      // step runs only after it succeeds (never rolled back).
      await verifierApi.deleteAgent(agentId);
      if (!chained) return { registrationRemoved: false, registrarError: null };
      try {
        await deleteRegistrationToleratingNotFound(agentId);
        return { registrationRemoved: true, registrarError: null };
      } catch (error) {
        return { registrationRemoved: false, registrarError: error as Error };
      }
    },
    onSuccess: (result) => {
      invalidateDirectQueries();
      setPendingAction(null);
      if (result.registrarError) {
        setActionStatus('');
        setActionError('');
        setRegistrarWarning(
          `The Verifier deletion completed, but the Registrar registration for ${agentId} remains ` +
            `(${result.registrarError.message}). The agent must re-register with the Registrar before it can be re-attested.`,
        );
        return;
      }
      setRegistrarWarning('');
      setActionError('');
      setActionStatus(
        result.registrationRemoved
          ? 'Agent deleted on the Verifier and its registration removed on the Registrar — the fleet list refreshes within one refresh interval.'
          : 'Agent deleted on the Verifier — the fleet list refreshes within one refresh interval.',
      );
    },
    onError: (error: unknown) => {
      setActionStatus('');
      setRegistrarWarning('');
      setActionError((error as Error).message || 'The operation failed.');
    },
  });

  const deleteRegistrationMutation = useMutation({
    mutationFn: () => registrarApi.deleteAgent(agentId),
    onSuccess: () => {
      invalidateDirectQueries();
      setActionError('');
      setActionStatus('Registration deleted on the Registrar — the fleet list refreshes within one refresh interval.');
      setPendingAction(null);
    },
    onError: (error: unknown) => {
      setActionStatus('');
      setActionError((error as Error).message || 'The operation failed.');
    },
  });

  // FR-109: retries only the Registrar deletion — the Verifier deletion
  // already completed and is never re-issued.
  const retryRegistrarMutation = useMutation({
    mutationFn: () => deleteRegistrationToleratingNotFound(agentId),
    onSuccess: () => {
      invalidateDirectQueries();
      setRegistrarWarning('');
      setActionStatus('Registration deleted on the Registrar — the fleet list refreshes within one refresh interval.');
    },
    onError: (error: unknown) => {
      setActionStatus('');
      setRegistrarWarning(
        `The Registrar registration for ${agentId} still remains (${(error as Error).message}). ` +
          'The agent must re-register with the Registrar before it can be re-attested.',
      );
    },
  });

  const reactivateMutation = useMutation({
    mutationFn: () => verifierApi.reactivateAgent(agentId),
    onSuccess: () => {
      invalidateDirectQueries();
      setActionError('');
      setActionStatus('Reactivate issued — the Verifier resumes monitoring this agent.');
    },
    onError: (error: unknown) => {
      setActionStatus('');
      setActionError((error as Error).message || 'Reactivate failed.');
    },
  });

  const anyDeletePending =
    deleteAgentMutation.isPending || deleteRegistrationMutation.isPending || retryRegistrarMutation.isPending;

  function openDeleteAgentDialog() {
    // FR-109: the chained option is never pre-checked.
    setRemoveRegistration(false);
    setPendingAction('delete-agent');
  }

  return (
    <div className="section">
      <h2 className="section__title">Direct Mode Actions</h2>
      <p style={{ fontSize: '13px', color: 'var(--color-warning, #e8a317)', marginBottom: '12px' }}>
        No dashboard audit trail, two-person rule, or RBAC applies in Direct Mode (SR-032):
        access is governed exclusively by Keylime's client-certificate authorization.
      </p>
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => reactivateMutation.mutate()}
          disabled={reactivateMutation.isPending}
          style={buttonStyle(false)}
        >
          {reactivateMutation.isPending ? 'Reactivating...' : 'Reactivate on Verifier'}
        </button>
        <button
          type="button"
          onClick={openDeleteAgentDialog}
          disabled={anyDeletePending}
          style={buttonStyle(true)}
        >
          Delete agent
        </button>
        <button
          type="button"
          onClick={() => setPendingAction('delete-registrar')}
          disabled={anyDeletePending}
          style={buttonStyle(true)}
        >
          Delete Registrar Registration
        </button>
      </div>
      {deleteAgentMutation.isPending && (
        <div style={{ ...STATUS_STYLE, color: 'var(--color-text-secondary)' }}>
          Deleting agent on the Verifier...
        </div>
      )}
      {deleteRegistrationMutation.isPending && (
        <div style={{ ...STATUS_STYLE, color: 'var(--color-text-secondary)' }}>
          Deleting registration on the Registrar...
        </div>
      )}
      {actionStatus && (
        <div style={{ ...STATUS_STYLE, color: 'var(--color-success, #34a853)' }}>{actionStatus}</div>
      )}
      {actionError && (
        <div style={{ ...STATUS_STYLE, color: 'var(--color-danger, #ea4335)' }}>{actionError}</div>
      )}
      {registrarWarning && (
        <div style={{ ...STATUS_STYLE, color: 'var(--color-warning, #e8a317)' }}>
          {registrarWarning}{' '}
          <button
            type="button"
            onClick={() => retryRegistrarMutation.mutate()}
            disabled={retryRegistrarMutation.isPending}
            style={retryButtonStyle()}
          >
            {retryRegistrarMutation.isPending ? 'Retrying...' : RETRY_REGISTRAR_DELETION_LABEL}
          </button>
        </div>
      )}
      {pendingAction === 'delete-agent' && (
        <ConfirmDialog
          title="Delete agent?"
          message={`This sends DELETE /v2.0/agents/${agentId} to the Keylime Verifier and stops attestation for this agent. It cannot be undone, and no audit entry is recorded in this mode.`}
          confirmLabel="Delete"
          destructive
          onCancel={() => setPendingAction(null)}
          onConfirm={() => deleteAgentMutation.mutate(removeRegistration)}
        >
          <RegistrationRemovalOption checked={removeRegistration} onChange={setRemoveRegistration} />
        </ConfirmDialog>
      )}
      {pendingAction === 'delete-registrar' && (
        <ConfirmDialog
          title="Delete Registrar registration?"
          message={`This sends DELETE /v2.0/agents/${agentId} to the Keylime Registrar and removes the registration record. It cannot be undone, and no audit entry is recorded in this mode.`}
          confirmLabel="Delete"
          destructive
          onCancel={() => setPendingAction(null)}
          onConfirm={() => deleteRegistrationMutation.mutate()}
        />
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

function retryButtonStyle(): React.CSSProperties {
  return {
    marginLeft: '8px',
    padding: '4px 12px',
    fontSize: '12px',
    fontWeight: 600,
    border: '1px solid var(--color-warning, #e8a317)',
    borderRadius: 'var(--radius-sm)',
    background: 'var(--color-surface)',
    color: 'var(--color-text)',
    cursor: 'pointer',
  };
}
