import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { agentsApi } from '@/api/agents';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useToasts } from '@/components/notifications/ToastContext';
import { useAuth } from '@/hooks/useAuth';
import { extractApiErrorMessage } from '@/utils/apiError';

interface AgentActionsProps {
  agentId: string;
}

/**
 * FR-019: per-agent actions in Backend Mode. Delete removes the agent
 * from the Keylime Verifier and is rendered ONLY for the Admin role
 * (the spec's acceptance scenario says it MUST NOT be rendered for
 * Operator — hidden, not disabled). Reactivate, Stop, Force Attest,
 * View Quotes, and Export are spec'd follow-ups.
 */
export function AgentActions({ agentId }: AgentActionsProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showAppToast } = useToasts();

  const deleteMutation = useMutation({
    mutationFn: () => agentsApi.deleteAgent(agentId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['agents'] });
      void queryClient.invalidateQueries({ queryKey: ['agent', agentId] });
      setConfirmingDelete(false);
      showAppToast({
        title: 'Agent deleted',
        message: `Agent ${agentId} was removed from the Keylime Verifier.`,
        level: 'success',
      });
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

  // FR-019: hide (do not disable) Delete for non-Admin roles.
  if (!isAdmin()) return null;

  return (
    <div className="section" style={{ marginBottom: '20px' }}>
      <h2 className="section__title">Agent Actions</h2>
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setConfirmingDelete(true)}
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
          onConfirm={() => deleteMutation.mutate()}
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
