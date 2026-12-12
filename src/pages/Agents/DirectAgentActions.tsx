import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { registrarApi } from '@/api/direct/registrar';
import { useInvalidateDirectQueries } from '@/api/direct/hooks';
import { verifierApi } from '@/api/direct/verifier';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';

type DestructiveAction = 'delete-verifier' | 'delete-registrar';
type PendingAction = DestructiveAction | null;

interface DirectAgentActionsProps {
  agentId: string;
}

const STATUS_STYLE: React.CSSProperties = { fontSize: '13px', marginTop: '10px' };

/**
 * FR-105: management operations Keylime natively supports, issued directly
 * against the Verifier and Registrar. RBAC, the audit trail, and the
 * two-person rule are backend capabilities that do not exist in this mode
 * (SR-032), so destructive actions demand an explicit confirmation dialog
 * and a visible hint about the missing safeguards.
 */
export function DirectAgentActions({ agentId }: DirectAgentActionsProps) {
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [actionStatus, setActionStatus] = useState('');
  const [actionError, setActionError] = useState('');
  const invalidateDirectQueries = useInvalidateDirectQueries();

  const mutationState = useMutation({
    mutationFn: async (action: DestructiveAction) => {
      if (action === 'delete-verifier') return verifierApi.deleteAgent(agentId);
      return registrarApi.deleteAgent(agentId);
    },
    onSuccess: (_result, action) => {
      invalidateDirectQueries();
      setActionError('');
      setActionStatus(
        action === 'delete-verifier'
          ? `Agent deleted on the Verifier — the fleet list refreshes within one refresh interval.`
          : `Registration deleted on the Registrar — the fleet list refreshes within one refresh interval.`,
      );
      setPendingAction(null);
    },
    onError: (error: unknown) => {
      setActionStatus('');
      setActionError((error as Error).message || 'The operation failed.');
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
          onClick={() => setPendingAction('delete-verifier')}
          disabled={mutationState.isPending}
          style={buttonStyle(true)}
        >
          Delete on Verifier
        </button>
        <button
          type="button"
          onClick={() => setPendingAction('delete-registrar')}
          disabled={mutationState.isPending}
          style={buttonStyle(true)}
        >
          Delete Registrar Registration
        </button>
      </div>
      {mutationState.isPending && pendingAction && (
        <div style={{ ...STATUS_STYLE, color: 'var(--color-text-secondary)' }}>
          {pendingAction === 'delete-verifier'
            ? 'Deleting agent on the Verifier...'
            : 'Deleting registration on the Registrar...'}
        </div>
      )}
      {actionStatus && (
        <div style={{ ...STATUS_STYLE, color: 'var(--color-success, #34a853)' }}>{actionStatus}</div>
      )}
      {actionError && (
        <div style={{ ...STATUS_STYLE, color: 'var(--color-danger, #ea4335)' }}>{actionError}</div>
      )}
      {pendingAction && (
        <ConfirmDialog
          title={pendingAction === 'delete-verifier' ? 'Delete agent on Verifier?' : 'Delete Registrar registration?'}
          message={
            pendingAction === 'delete-verifier'
              ? `This sends DELETE /v2.0/agents/${agentId} to the Keylime Verifier and stops attestation for this agent. It cannot be undone, and no audit entry is recorded in this mode.`
              : `This sends DELETE /v2.0/agents/${agentId} to the Keylime Registrar and removes the registration record. It cannot be undone, and no audit entry is recorded in this mode.`
          }
          confirmLabel="Delete"
          destructive
          onCancel={() => setPendingAction(null)}
          onConfirm={() => mutationState.mutate(pendingAction)}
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
