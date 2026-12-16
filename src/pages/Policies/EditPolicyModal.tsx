import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import '@/components/common/common.css';
import { policiesApi } from '@/api/policies';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useToasts } from '@/components/notifications/ToastContext';
import { apiErrorMessage } from '@/utils/apiErrors';
import type { Policy, PolicyChange } from '@/types';
import { buttonStyle, ERROR_STYLE, FIELD_STYLE, LABEL_STYLE } from './policyFormStyles';

const STAGE_FAILED_MESSAGE =
  'Staging the policy change failed. Check the backend connection and try again.';
const APPROVE_FAILED_MESSAGE =
  'Approving the policy change failed. The change remains staged as pending approval.';

interface EditPolicyModalProps {
  policy: Policy;
  onCancel: () => void;
  /** Called after the change was applied or explicitly left pending. */
  onDone: () => void;
}

/**
 * FR-034: edit-and-approve flow (Admin only). Submitting stages the
 * new content via PUT /api/policies/:id (status `pending_approval`);
 * the same Admin may then self-approve it via
 * POST /api/policies/changes/:id/approve, which applies the staged
 * content and bumps the policy version.
 */
export function EditPolicyModal({ policy, onCancel, onDone }: EditPolicyModalProps) {
  const queryClient = useQueryClient();
  const { showAppToast } = useToasts();

  const [content, setContent] = useState(policy.content ?? '');
  const [validationError, setValidationError] = useState('');
  const [stagedChange, setStagedChange] = useState<PolicyChange | null>(null);

  const stageMutation = useMutation({
    mutationFn: () => policiesApi.update(policy.id, { content }),
    onSuccess: (response) => setStagedChange(response.data),
    onError: (error: unknown) => {
      showAppToast({
        title: 'Failed to stage policy change',
        message: apiErrorMessage(error, STAGE_FAILED_MESSAGE),
        level: 'error',
      });
    },
  });

  const approveMutation = useMutation({
    mutationFn: (changeId: string) => policiesApi.approveChange(changeId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['policies'] });
      showAppToast({
        title: 'Change applied',
        message: `Policy "${policy.name}" was updated to version ${stagedChange?.proposed_version ?? ''}.`,
        level: 'success',
      });
      onDone();
    },
    onError: (error: unknown) => {
      showAppToast({
        title: 'Failed to approve policy change',
        message: apiErrorMessage(error, APPROVE_FAILED_MESSAGE),
        level: 'error',
      });
    },
  });

  if (stagedChange) {
    return (
      <ConfirmDialog
        title="Approve policy change"
        message={
          <>
            The change for policy "{policy.name}" is staged
            (version {stagedChange.previous_version} → {stagedChange.proposed_version}).
            Approve and apply it now?
          </>
        }
        confirmLabel={approveMutation.isPending ? 'Approving...' : 'Approve & apply'}
        cancelLabel="Keep pending"
        onConfirm={() => approveMutation.mutate(stagedChange.id)}
        onCancel={() => {
          showAppToast({
            title: 'Change staged',
            message: `The change for policy "${policy.name}" remains pending approval.`,
            level: 'success',
          });
          onDone();
        }}
      />
    );
  }

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!content.trim()) {
      setValidationError('Policy content must not be empty.');
      return;
    }
    setValidationError('');
    stageMutation.mutate();
  };

  return (
    <div className="dialog-overlay" onClick={onCancel}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label={`Edit policy ${policy.name}`}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="dialog__title">Edit Policy: {policy.name}</h2>
        <form onSubmit={handleSubmit} aria-label={`Edit policy ${policy.name}`}>
          <label htmlFor="policy-edit-content" style={LABEL_STYLE}>
            Content * (version {policy.version})
          </label>
          <textarea
            id="policy-edit-content"
            style={{ ...FIELD_STYLE, fontFamily: 'monospace' }}
            rows={14}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            required
          />
          {validationError && <div role="alert" style={ERROR_STYLE}>{validationError}</div>}
          <div className="dialog__actions" style={{ marginTop: '16px' }}>
            <button type="button" onClick={onCancel} style={buttonStyle('var(--color-surface)', 'var(--color-text)')}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={stageMutation.isPending}
              style={buttonStyle('var(--color-primary)', 'white')}
            >
              {stageMutation.isPending ? 'Staging...' : 'Submit Change'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
