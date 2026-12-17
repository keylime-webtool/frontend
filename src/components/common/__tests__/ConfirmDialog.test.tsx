import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { ConfirmDialog } from '../ConfirmDialog';

describe('ConfirmDialog', () => {
  it('renders an accessible modal dialog with the confirmation message', () => {
    render(
      <ConfirmDialog
        title="Delete agent?"
        message="This cannot be undone."
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByRole('dialog', { name: 'Delete agent?' })).toBeInTheDocument();
    expect(screen.getByText('This cannot be undone.')).toBeInTheDocument();
  });

  it('invokes onConfirm only when the confirm button is clicked', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        title="Delete agent?"
        message="msg"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('invokes onCancel from the cancel button and from the overlay click', () => {
    const onCancel = vi.fn();
    const { container } = render(
      <ConfirmDialog title="T" message="m" onConfirm={vi.fn()} onCancel={onCancel} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(container.querySelector('.dialog-overlay')!);
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('supports custom button labels', () => {
    render(
      <ConfirmDialog
        title="T"
        message="m"
        confirmLabel="Delete"
        cancelLabel="Abort"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abort' })).toBeInTheDocument();
  });

  it('renders children inside the dialog without altering its accessible name (FR-109)', () => {
    render(
      <ConfirmDialog
        title="Delete agent?"
        message="m"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      >
        <label>
          <input type="checkbox" defaultChecked={false} onChange={() => undefined} />
          Also delete Registrar registration
        </label>
      </ConfirmDialog>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Delete agent?' });
    expect(within(dialog).getByLabelText('Also delete Registrar registration')).not.toBeChecked();
  });
});
