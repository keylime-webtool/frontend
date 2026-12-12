import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TopBar } from '../TopBar';
import { useAuthStore } from '@/store/authStore';
import { useVisualizationStore } from '@/store/visualizationStore';
import { useConnectionModeStore } from '@/store/connectionModeStore';
import type { User } from '@/types';

const mockNavigate = vi.fn();
vi.mock('react-router', async () => {
  const actual = await vi.importActual('react-router');
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock('@/api/auth', () => ({
  authApi: {
    logout: vi.fn().mockResolvedValue({ data: null }),
  },
}));

vi.mock('@/api/notifications', () => ({
  notificationsApi: {
    list: vi.fn().mockResolvedValue({ data: { items: [], page: 1, page_size: 50, total_items: 0, total_pages: 0 } }),
    markRead: vi.fn().mockResolvedValue({ data: {} }),
  },
}));

import { authApi } from '@/api/auth';

const logoutMock = vi.mocked(authApi.logout);

const admin: User = { id: '1', name: 'Jane Doe', email: 'j@t.com', role: 'admin' };

beforeEach(() => {
  mockNavigate.mockClear();
  logoutMock.mockClear();
  sessionStorage.clear();
  useAuthStore.setState({ user: admin, isAuthenticated: true });
});

function renderTopBar(props?: Partial<Parameters<typeof TopBar>[0]>) {
  const defaults = {
    selectedTimeRange: '24h',
    onTimeRangeChange: vi.fn(),
    onToggleSidebar: vi.fn(),
  };
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <TopBar {...defaults} {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('TopBar', () => {
  it('renders user initials from name', () => {
    renderTopBar();
    expect(screen.getByText('JD')).toBeInTheDocument();
  });

  it('renders user name', () => {
    renderTopBar();
    expect(screen.getByText('Jane Doe')).toBeInTheDocument();
  });

  it('shows a Sign in link for anonymous users that preserves the current page', () => {
    useAuthStore.setState({ user: null, isAuthenticated: false });
    renderTopBar();
    const signIn = screen.getByRole('link', { name: 'Sign in' });
    expect(signIn).toBeInTheDocument();
    expect(signIn.getAttribute('href')).toBe('/login?returnTo=%2F');
    expect(screen.queryByText('Sign out')).toBeNull();
  });

  it('shows the user role next to the identity', () => {
    renderTopBar();
    expect(screen.getByText('Jane Doe')).toBeInTheDocument();
    expect(screen.getByText('admin')).toBeInTheDocument();
  });

  it('shows a friendly profile instead of the opaque subject id', () => {
    const subjectId = '994ad5a8d-ba4b-46b6-8126-71410c4de932';
    useAuthStore.setState({
      user: { id: subjectId, name: subjectId, role: 'admin' },
      isAuthenticated: true,
    });

    renderTopBar();

    expect(screen.getByText('Signed in')).toBeInTheDocument();
    expect(screen.queryByText(subjectId)).toBeNull();
    expect(screen.getByText('admin')).toBeInTheDocument();
    // The full subject id stays available for debugging via the tooltip.
    expect(screen.getByRole('button', { name: 'User account' }).getAttribute('title')).toContain(
      subjectId,
    );
  });

  it('prefers the email over an opaque subject id', () => {
    const subjectId = '1b0e6f2a-9c3d-4e8b-a7f5-3d2c1b0a9e8f';
    useAuthStore.setState({
      user: { id: subjectId, name: subjectId, email: 'jane@example.com', role: 'viewer' },
      isAuthenticated: true,
    });

    renderTopBar();

    expect(screen.getByText('jane@example.com')).toBeInTheDocument();
    expect(screen.queryByText(subjectId)).toBeNull();
  });

  it('signs out through the API, clears the session, and navigates home', async () => {
    renderTopBar();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => expect(useAuthStore.getState().isAuthenticated).toBe(false));
    expect(logoutMock).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().user).toBeNull();
    expect(sessionStorage.getItem('access_token')).toBeNull();
    expect(mockNavigate).toHaveBeenCalledWith('/');
  });

  it('clears the session locally even when the logout endpoint fails', async () => {
    logoutMock.mockRejectedValueOnce(new Error('backend down'));
    renderTopBar();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => expect(useAuthStore.getState().isAuthenticated).toBe(false));
    expect(mockNavigate).toHaveBeenCalledWith('/');
  });

  it('renders time range buttons', () => {
    renderTopBar();
    expect(screen.getByText('1h')).toBeInTheDocument();
    expect(screen.getByText('6h')).toBeInTheDocument();
    expect(screen.getByText('24h')).toBeInTheDocument();
    expect(screen.getByText('7d')).toBeInTheDocument();
    expect(screen.getByText('30d')).toBeInTheDocument();
  });

  it('calls onTimeRangeChange when a time button is clicked', () => {
    const onChange = vi.fn();
    renderTopBar({ onTimeRangeChange: onChange });
    fireEvent.click(screen.getByText('7d'));
    expect(onChange).toHaveBeenCalledWith('7d');
  });

  it('submits search and navigates to agents', () => {
    renderTopBar();
    const input = screen.getByLabelText('Search agents');
    fireEvent.change(input, { target: { value: 'abc-123' } });
    fireEvent.submit(input.closest('form')!);
    expect(mockNavigate).toHaveBeenCalledWith('/agents?q=abc-123');
  });

  it('calls onToggleSidebar', () => {
    const toggle = vi.fn();
    renderTopBar({ onToggleSidebar: toggle });
    fireEvent.click(screen.getByLabelText('Toggle sidebar'));
    expect(toggle).toHaveBeenCalledOnce();
  });

  it('navigates to settings page', () => {
    renderTopBar();
    fireEvent.click(screen.getByLabelText('Settings'));
    expect(mockNavigate).toHaveBeenCalledWith('/settings');
  });

  it('toggles theme from light to dark', () => {
    useVisualizationStore.setState({ theme: 'light' });
    renderTopBar();
    fireEvent.click(screen.getByLabelText('Switch to dark theme'));
    expect(useVisualizationStore.getState().theme).toBe('dark');
  });

  it('toggles theme from dark to light', () => {
    useVisualizationStore.setState({ theme: 'dark' });
    renderTopBar();
    fireEvent.click(screen.getByLabelText('Switch to light theme'));
    expect(useVisualizationStore.getState().theme).toBe('light');
  });

  it('does not navigate on empty search submit', () => {
    renderTopBar();
    const form = screen.getByLabelText('Search agents').closest('form')!;
    fireEvent.submit(form);
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe('TopBar in Direct Mode (FR-106, SR-032)', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: admin, isAuthenticated: true });
    useConnectionModeStore.setState({
      mode: 'direct',
      verifierUrl: 'https://verifier:8881',
      registrarUrl: 'https://registrar:8891',
    });
  });

  it('shows the persistent Direct Mode indicator', () => {
    renderTopBar();
    expect(screen.getByText('Direct Mode')).toBeInTheDocument();
  });

  it('hides dashboard auth and RBAC surfaces', () => {
    renderTopBar();
    expect(screen.queryByText('Jane Doe')).toBeNull();
    expect(screen.queryByText('admin')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
  });

  it('does not show a Sign in entry point for anonymous users', () => {
    useAuthStore.setState({ user: null, isAuthenticated: false });
    renderTopBar();
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
  });

  it('keeps non-auth controls available', () => {
    renderTopBar();
    expect(screen.getByLabelText('Settings')).toBeInTheDocument();
    expect(screen.getByLabelText('Search agents')).toBeInTheDocument();
    expect(screen.getByText('24h')).toBeInTheDocument();
  });
});
