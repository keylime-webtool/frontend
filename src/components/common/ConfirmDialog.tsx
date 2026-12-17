import './common.css';

interface ConfirmDialogProps {
  title: string;
  message: React.ReactNode;
  /**
   * Optional extra dialog content rendered between the message and the
   * action buttons — e.g. the FR-109 chained-delete checkbox. Callers
   * own the state of anything rendered here.
   */
  children?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Explicit confirmation for destructive actions (FR-105). Rendered as a
 * modal dialog so the request is never issued until the user confirms.
 */
export function ConfirmDialog({
  title,
  message,
  children,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <div className="dialog-overlay" onClick={onCancel}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="dialog__title">{title}</h2>
        <div className="dialog__message">{message}</div>
        {children ? <div className="dialog__options">{children}</div> : null}
        <div className="dialog__actions">
          <button
            type="button"
            onClick={onCancel}
            style={{
              padding: '8px 20px',
              fontSize: '14px',
              fontWeight: 500,
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--color-surface)',
              color: 'var(--color-text)',
              cursor: 'pointer',
            }}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            style={{
              padding: '8px 20px',
              fontSize: '14px',
              fontWeight: 600,
              border: 'none',
              borderRadius: 'var(--radius-sm)',
              background: destructive ? 'var(--color-danger, #ea4335)' : 'var(--color-primary)',
              color: 'white',
              cursor: 'pointer',
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
