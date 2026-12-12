import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { useQuery, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NotificationProvider } from '../NotificationProvider';
import { ToastProvider } from '../ToastProvider';
import { useAuthStore } from '@/store/authStore';
import { useConnectionModeStore } from '@/store/connectionModeStore';
import type { NotificationRecord } from '@/types';

interface CapturedWebSocketOptions {
  channel: string;
  enabled?: boolean;
  onMessage: (data: unknown) => void;
}

let wsOptions: CapturedWebSocketOptions | undefined;

vi.mock('@/hooks/useWebSocket', () => ({
  useWebSocket: (options: CapturedWebSocketOptions) => {
    wsOptions = options;
    return { connected: true };
  },
}));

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

const notificationsQueryFn = vi.fn().mockResolvedValue({
  data: { items: [], page: 1, page_size: 50, total_items: 0, total_pages: 0 },
});

function NotificationsConsumer() {
  useQuery({
    queryKey: ['notifications', 'list', '', '', ''],
    queryFn: () => notificationsQueryFn(),
  });
  return null;
}

function renderProvider() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ToastProvider>
          <NotificationProvider>
            <NotificationsConsumer />
          </NotificationProvider>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function emitWebSocketMessage(data: unknown) {
  act(() => wsOptions?.onMessage(data));
}

beforeEach(() => {
  vi.clearAllMocks();
  wsOptions = undefined;
  useAuthStore.setState({
    user: { id: '1', name: 'Test', role: 'admin' },
    isAuthenticated: true,
  });
});

describe('NotificationProvider', () => {
  it('subscribes to the notifications channel', () => {
    renderProvider();
    expect(wsOptions?.channel).toBe('notifications');
  });

  it('does not connect when unauthenticated', () => {
    useAuthStore.setState({ user: null, isAuthenticated: false });
    renderProvider();
    expect(wsOptions?.enabled).toBe(false);
  });

  it('does not connect in Direct Mode even when authenticated (NFR-021, FR-104)', () => {
    useConnectionModeStore.setState({
      mode: 'direct',
      verifierUrl: 'https://verifier:8881',
      registrarUrl: 'https://registrar:8891',
    });
    try {
      renderProvider();
      expect(wsOptions?.enabled).toBe(false);
    } finally {
      useConnectionModeStore.setState({ mode: 'production', verifierUrl: '', registrarUrl: '' });
    }
  });

  it('invalidates notifications queries on notification.created', async () => {
    renderProvider();
    await waitFor(() => expect(notificationsQueryFn).toHaveBeenCalledTimes(1));

    emitWebSocketMessage({ type: 'notification.created', data: notification() });

    await waitFor(() => expect(notificationsQueryFn).toHaveBeenCalledTimes(2));
  });

  it('ignores messages other than notification.created', async () => {
    renderProvider();
    await waitFor(() => expect(notificationsQueryFn).toHaveBeenCalledTimes(1));

    emitWebSocketMessage({ type: 'something.else', data: notification() });

    expect(notificationsQueryFn).toHaveBeenCalledTimes(1);
  });

  it('shows a toast for critical notifications', () => {
    renderProvider();

    emitWebSocketMessage({ type: 'notification.created', data: notification() });

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Agent stopped responding')).toBeInTheDocument();
  });

  it('does not show a toast for non-critical notifications', () => {
    renderProvider();

    emitWebSocketMessage({ type: 'notification.created', data: notification({ severity: 'warning' }) });

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('coalesces duplicate notifications with the same dedup_key', () => {
    renderProvider();

    emitWebSocketMessage({ type: 'notification.created', data: notification() });
    emitWebSocketMessage({
      type: 'notification.created',
      data: notification({ id: 'notif-2' }),
    });

    const alerts = screen.getAllByRole('alert');
    expect(alerts).toHaveLength(1);
  });

  it('shows separate toasts for different dedup_keys', () => {
    renderProvider();

    emitWebSocketMessage({ type: 'notification.created', data: notification() });
    emitWebSocketMessage({
      type: 'notification.created',
      data: notification({ id: 'notif-2', dedup_key: 'agent-002-comm_error' }),
    });

    expect(screen.getAllByRole('alert')).toHaveLength(2);
  });
});
