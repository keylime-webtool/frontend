import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NotificationBell } from '../NotificationBell';
import { useAuthStore } from '@/store/authStore';
import type { NotificationRecord } from '@/types';

vi.mock('@/api/notifications', () => {
  const list = vi.fn().mockResolvedValue({ data: emptyPage() });
  return {
    notificationsApi: {
      list,
      markRead: vi.fn().mockResolvedValue({ data: {} }),
    },
  };
});

import { notificationsApi } from '@/api/notifications';

const listMock = vi.mocked(notificationsApi.list);
const markReadMock = vi.mocked(notificationsApi.markRead);

function emptyPage() {
  return { items: [], page: 1, page_size: 50, total_items: 0, total_pages: 0 };
}

function notification(overrides: Partial<NotificationRecord> = {}): NotificationRecord {
  return {
    id: 'notif-1',
    keylime_type: 'comm_error',
    agent_id: 'agent-001',
    event_id: 'comm_error.agent_status',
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

function renderBell() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listMock.mockResolvedValue({ data: emptyPage() } as never);
  useAuthStore.setState({
    user: { id: '1', name: 'Test', role: 'admin' },
    isAuthenticated: true,
  });
});

describe('NotificationBell', () => {
  it('shows the unread badge count', async () => {
    listMock.mockResolvedValue({
      data: {
        ...emptyPage(),
        items: [notification(), notification({ id: 'notif-2' }), notification({ id: 'notif-3', read_at: '2026-12-01T11:00:00Z' })],
      },
    } as never);
    renderBell();

    expect(await screen.findByRole('button', { name: '2 unread notifications' })).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('hides the badge when there are no unread notifications', async () => {
    listMock.mockResolvedValue({
      data: { ...emptyPage(), items: [notification({ read_at: '2026-12-01T11:00:00Z' })] },
    } as never);
    renderBell();

    expect(await screen.findByRole('button', { name: 'Notifications' })).toBeInTheDocument();
    expect(document.querySelector('.notification-bell__badge')).toBeNull();
  });

  it('opens the panel and lists notifications', async () => {
    listMock.mockResolvedValue({ data: { ...emptyPage(), items: [notification()] } } as never);
    renderBell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications' }));
    const panel = await screen.findByRole('dialog', { name: 'Notifications' });
    expect(within(panel).getByText('Notifications')).toBeInTheDocument();
    expect(within(panel).getByText('1 unread')).toBeInTheDocument();
    expect(screen.getByText('Agent stopped responding')).toBeInTheDocument();
    expect(screen.getAllByText('Agent unreachable').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('agent-001')).toBeInTheDocument();
  });

  it('shows the empty state when there are no notifications', async () => {
    renderBell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications' }));
    expect(await screen.findByText('No new notifications')).toBeInTheDocument();
  });

  it('marks a notification as read on row click and decrements the badge', async () => {
    let notif1Read = false;
    markReadMock.mockImplementation(async () => {
      notif1Read = true;
      return { data: {} } as never;
    });
    listMock.mockImplementation(async () => ({
      data: {
        ...emptyPage(),
        items: [
          notification({ read_at: notif1Read ? '2026-12-01T12:00:00Z' : null }),
          notification({ id: 'notif-2' }),
        ],
      },
    } as never));
    renderBell();

    const bell = await screen.findByRole('button', { name: '2 unread notifications' });
    fireEvent.click(bell);

    const row = await screen.findByRole('button', { name: 'Mark notification notif-1 as read' });
    fireEvent.click(row);

    await waitFor(() => expect(markReadMock).toHaveBeenCalledWith('notif-1'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '1 unread notifications' })).toBeInTheDocument(),
    );
  });

  it('does not render a read action for already-read notifications', async () => {
    listMock.mockResolvedValue({
      data: { ...emptyPage(), items: [notification({ read_at: '2026-12-01T11:00:00Z' })] },
    } as never);
    renderBell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications' }));
    await screen.findByText('Agent stopped responding');
    expect(screen.queryByRole('button', { name: /mark notification/i })).toBeNull();
  });

  it('applies panel filters as query params', async () => {
    renderBell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications' }));
    await screen.findByRole('dialog', { name: 'Notifications' });

    fireEvent.change(screen.getByLabelText('Filter notifications by type'), { target: { value: 'comm_error' } });
    fireEvent.change(screen.getByLabelText('Filter notifications by severity'), { target: { value: 'critical' } });

    await waitFor(() =>
      expect(listMock).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'comm_error', severity: 'critical' }),
      ),
    );
  });

  it('renders the bell with data for anonymous users', async () => {
    useAuthStore.setState({ user: null, isAuthenticated: false });
    listMock.mockResolvedValue({ data: { ...emptyPage(), items: [notification()] } } as never);
    renderBell();

    const bell = await screen.findByRole('button', { name: '1 unread notifications' });
    fireEvent.click(bell);
    expect(await screen.findByText('Agent stopped responding')).toBeInTheDocument();
  });

  it('hides the bell when the backend rejects anonymous access', async () => {
    useAuthStore.setState({ user: null, isAuthenticated: false });
    listMock.mockRejectedValue({ response: { status: 401 } } as never);
    renderBell();

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /notifications/i })).toBeNull(),
    );
    expect(markReadMock).not.toHaveBeenCalled();
  });

  it('does not render the mark-read affordance for the viewer role', async () => {
    useAuthStore.setState({
      user: { id: '2', name: 'View User', role: 'viewer' },
      isAuthenticated: true,
    });
    listMock.mockResolvedValue({ data: { ...emptyPage(), items: [notification()] } } as never);
    renderBell();

    fireEvent.click(await screen.findByRole('button', { name: '1 unread notifications' }));
    expect(await screen.findByText('Agent stopped responding')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /mark notification/i })).toBeNull();
    expect(markReadMock).not.toHaveBeenCalled();
  });

  it('rolls back the optimistic read when marking fails', async () => {
    listMock.mockImplementation(async () => ({
      data: {
        ...emptyPage(),
        items: [notification(), notification({ id: 'notif-2' })],
      },
    } as never));
    markReadMock.mockRejectedValue({ response: { status: 403 } } as never);
    renderBell();

    fireEvent.click(await screen.findByRole('button', { name: '2 unread notifications' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark notification notif-1 as read' }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: '2 unread notifications' })).toBeInTheDocument(),
    );
  });
});
