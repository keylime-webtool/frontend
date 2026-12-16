import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import '@/components/common/common.css';
import { policiesApi, type CreatePolicyRequest } from '@/api/policies';
import { useToasts } from '@/components/notifications/ToastContext';
import { apiErrorMessage } from '@/utils/apiErrors';
import type { PolicyKind } from '@/types';
import { buttonStyle, ERROR_STYLE, FIELD_STYLE, LABEL_STYLE } from './policyFormStyles';

const CREATE_FAILED_MESSAGE =
  'Creating the policy failed. Check the backend connection and try again.';

const KIND_OPTIONS: Array<{ value: PolicyKind; label: string }> = [
  { value: 'ima', label: 'IMA' },
  { value: 'measured_boot', label: 'Measured Boot' },
];

interface PolicyFormModalProps {
  /** `import` focuses the file picker; `create` focuses the name field. */
  mode: 'create' | 'import';
  onCancel: () => void;
  /** Called after the policy was created and the list refreshed. */
  onCreated: () => void;
}

/**
 * FR-034: create a policy (POST /api/policies, Admin only). The same
 * form serves "New Policy" and "Import": in import mode the file
 * picker is focused, and a picked `.txt`/`.json` file only populates
 * the (still editable) content field client-side until submit.
 */
export function PolicyFormModal({ mode, onCancel, onCreated }: PolicyFormModalProps) {
  const queryClient = useQueryClient();
  const { showAppToast } = useToasts();
  const nameInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState('');
  const [kind, setKind] = useState<PolicyKind>('ima');
  const [content, setContent] = useState('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    if (mode === 'import') {
      fileInputRef.current?.focus();
    } else {
      nameInputRef.current?.focus();
    }
  }, [mode]);

  const createMutation = useMutation({
    mutationFn: (data: CreatePolicyRequest) => policiesApi.create(data),
    onSuccess: (response) => {
      queryClient.invalidateQueries({ queryKey: ['policies'] });
      showAppToast({
        title: 'Policy created',
        message: `Policy "${response.data.name}" was created.`,
        level: 'success',
      });
      onCreated();
    },
    onError: (error: unknown) => {
      showAppToast({
        title: 'Failed to create policy',
        message: apiErrorMessage(error, CREATE_FAILED_MESSAGE),
        level: 'error',
      });
    },
  });

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setValidationError('Policy name is required.');
      return;
    }
    setValidationError('');
    createMutation.mutate({ name: name.trim(), kind, content });
  };

  const handleFileSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setContent(String(reader.result ?? ''));
    reader.readAsText(file);
  };

  return (
    <div className="dialog-overlay" onClick={onCancel}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'import' ? 'Import Policy' : 'New Policy'}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="dialog__title">{mode === 'import' ? 'Import Policy' : 'New Policy'}</h2>
        <form onSubmit={handleSubmit} aria-label="Create policy">
          <label htmlFor="policy-name" style={LABEL_STYLE}>Name *</label>
          <input
            id="policy-name"
            ref={nameInputRef}
            style={FIELD_STYLE}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="policy-name"
            required
          />
          <label htmlFor="policy-kind" style={LABEL_STYLE}>Type</label>
          <select
            id="policy-kind"
            style={FIELD_STYLE}
            value={kind}
            onChange={(e) => setKind(e.target.value as PolicyKind)}
          >
            {KIND_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
          <label htmlFor="policy-file" style={LABEL_STYLE}>Upload from file (.txt / .json)</label>
          <input
            id="policy-file"
            ref={fileInputRef}
            type="file"
            accept=".txt,.json"
            style={FIELD_STYLE}
            onChange={handleFileSelected}
            aria-label="Policy content file"
          />
          <label htmlFor="policy-content" style={LABEL_STYLE}>Content *</label>
          <textarea
            id="policy-content"
            style={{ ...FIELD_STYLE, fontFamily: 'monospace' }}
            rows={12}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Policy content"
            required
          />
          {validationError && <div role="alert" style={ERROR_STYLE}>{validationError}</div>}
          <div className="dialog__actions" style={{ marginTop: '16px' }}>
            <button type="button" onClick={onCancel} style={buttonStyle('var(--color-surface)', 'var(--color-text)')}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              style={buttonStyle('var(--color-primary)', 'white')}
            >
              {createMutation.isPending ? 'Creating...' : 'Create Policy'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
