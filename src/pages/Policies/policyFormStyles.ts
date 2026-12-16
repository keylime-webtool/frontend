/** Shared inline styles for the policy form modals (matches AddAgentForm). */

export const FIELD_STYLE: React.CSSProperties = {
  padding: '8px 12px',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-sm)',
  fontSize: '13px',
  color: 'var(--color-text)',
  background: 'var(--color-surface)',
  width: '100%',
  boxSizing: 'border-box',
};

export const LABEL_STYLE: React.CSSProperties = {
  display: 'block',
  fontSize: '12px',
  fontWeight: 600,
  color: 'var(--color-text-secondary)',
  margin: '10px 0 4px',
};

export const ERROR_STYLE: React.CSSProperties = {
  color: 'var(--color-danger, #ea4335)',
  fontSize: '13px',
  marginTop: '10px',
};

export function buttonStyle(background: string, color: string): React.CSSProperties {
  return {
    padding: '8px 20px',
    fontSize: '14px',
    fontWeight: 500,
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius-sm)',
    background,
    color,
    cursor: 'pointer',
  };
}
