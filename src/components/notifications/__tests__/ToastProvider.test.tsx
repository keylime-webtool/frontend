import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { ToastProvider } from '../ToastProvider';
import { useToasts } from '../ToastContext';
import type { NotificationRecord } from '@/types';

const mockNavigate = vi.fn();
vi.mock('react-router', async () => {
  const actual = await vi.importActual('react-router');
  return { ...actual, useNavigate: () => mockNavigate };
});

function notification(overrides: Partial<NotificationRecord> = {}): NotificationRecord {
  return {
    id: 'notif-1',
    keylime_type: 'comm_error',
    agent_id: 'agent-001',
    event_id: null,
    severity_label: 'error',
    context: { message: 'Agent stopped responding' },
    meta_data: null,
    source_channel: 'zeromq',
    event_time: '2026-12-01T10:00:00Z',
    received_at: '2026-12-01T10:00:05Z',
    signature_valid: true,
    dedup_key: 'agent-001-comm_error',
    read_at: null,
    severity: 'critical',
    ...overrides,
  };
}

function ToastTrigger({ notification }: { notification: NotificationRecord }) {
  const { showToast } = useToasts();
  return (
    <button onClick={() => showToast(notification)}>Show toast</button>
  );
}

function AppToastTrigger({ onAction }: { onAction?: () => void }) {
  const { showAppToast } = useToasts();
  return (
    <button
      onClick={() =>
        showAppToast({
          title: 'Registrar registration remains',
          message: 'The registration still exists.',
          level: 'warning',
          action: onAction ? { label: 'Retry Registrar deletion', onAction } : undefined,
        })
      }
    >
      Show app toast
    </button>
  );
}

function renderWithToastTrigger(notification: NotificationRecord) {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <ToastTrigger notification={notification} />
      </ToastProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  mockNavigate.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('ToastProvider', () => {
  it('shows a toast with role=alert for critical notifications', () => {
    renderWithToastTrigger(notification());
    fireEvent.click(screen.getByRole('button', { name: 'Show toast' }));

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Agent stopped responding')).toBeInTheDocument();
    expect(screen.getByText('Agent unreachable')).toBeInTheDocument();
    expect(screen.getByText('agent-001')).toBeInTheDocument();
  });

  it('uses role=status for non-critical notifications', () => {
    renderWithToastTrigger(notification({ severity: 'warning' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show toast' }));

    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('auto-dismisses the toast after 8 seconds', () => {
    renderWithToastTrigger(notification());
    fireEvent.click(screen.getByRole('button', { name: 'Show toast' }));
    expect(screen.getByRole('alert')).toBeInTheDocument();

    act(() => { vi.advanceTimersByTime(7999); });
    expect(screen.getByRole('alert')).toBeInTheDocument();

    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('dismisses the toast manually', () => {
    renderWithToastTrigger(notification());
    fireEvent.click(screen.getByRole('button', { name: 'Show toast' }));

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification notif-1' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('navigates to the alert center on click', () => {
    renderWithToastTrigger(notification());
    fireEvent.click(screen.getByRole('button', { name: 'Show toast' }));

    fireEvent.click(screen.getByRole('button', { name: 'View notification notif-1 in Alert Center' }));
    expect(mockNavigate).toHaveBeenCalledWith('/alerts?severity=critical&type=agent_unresponsive');
  });

  it('navigates without a type filter for revocation notifications', () => {
    renderWithToastTrigger(notification({ keylime_type: 'revocation', dedup_key: 'agent-001-revocation' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show toast' }));

    fireEvent.click(screen.getByRole('button', { name: 'View notification notif-1 in Alert Center' }));
    expect(mockNavigate).toHaveBeenCalledWith('/alerts?severity=critical');
  });

  describe('app toasts — warning level and retry action (FR-109)', () => {
    function renderWithAppToastTrigger(onAction?: () => void) {
      return render(
        <MemoryRouter>
          <ToastProvider>
            <AppToastTrigger onAction={onAction} />
          </ToastProvider>
        </MemoryRouter>,
      );
    }

    it('renders a warning toast with role=alert and the warning style', () => {
      renderWithAppToastTrigger();
      fireEvent.click(screen.getByRole('button', { name: 'Show app toast' }));

      const alert = screen.getByRole('alert');
      expect(alert).toHaveClass('toast--warning');
      expect(alert).toHaveClass('toast--app');
      expect(screen.getByText('Registrar registration remains')).toBeInTheDocument();
    });

    it('renders the action button, runs it, and dismisses the toast', () => {
      const onAction = vi.fn();
      renderWithAppToastTrigger(onAction);
      fireEvent.click(screen.getByRole('button', { name: 'Show app toast' }));

      fireEvent.click(screen.getByRole('button', { name: 'Retry Registrar deletion' }));
      expect(onAction).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('never auto-dismisses a toast that carries an action', () => {
      renderWithAppToastTrigger(vi.fn());
      fireEvent.click(screen.getByRole('button', { name: 'Show app toast' }));

      act(() => { vi.advanceTimersByTime(60_000); });
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
  });
});
