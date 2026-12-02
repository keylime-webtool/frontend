import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { AuthCallback } from '../AuthCallback';
import { useAuthStore } from '@/store/authStore';
import { makeJwt } from '@/test/jwt';

const exchangeMock = vi.fn();
vi.mock('@/api/auth', () => ({
  authApi: {
    exchangeCode: (...args: unknown[]) => exchangeMock(...args),
  },
}));

const futureExp = Math.floor(Date.now() / 1000) + 900;
const validToken = makeJwt({ sub: 'u1', role: 'operator', name: 'Op User', exp: futureExp });

function renderCallback(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/auth/callback?code=c1&state=s1']}>
        <Routes>
          <Route path="/auth/callback" element={ui} />
          <Route path="/agents" element={<div>AGENTS PAGE</div>} />
          <Route path="/" element={<div>HOME PAGE</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function renderCallbackRoute(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/agents" element={<div>AGENTS PAGE</div>} />
          <Route path="/" element={<div>HOME PAGE</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  exchangeMock.mockReset();
  sessionStorage.clear();
  useAuthStore.setState({ user: null, isAuthenticated: false });
});

describe('AuthCallback', () => {
  it('exchanges the code, stores the session, and returns to the stored location', async () => {
    exchangeMock.mockResolvedValue({ data: { access_token: validToken, expires_in: 900 } });
    sessionStorage.setItem('login_return_to', '/agents');

    renderCallbackRoute('/auth/callback?code=c1&state=s1');

    expect(await screen.findByText('AGENTS PAGE')).toBeInTheDocument();
    expect(exchangeMock).toHaveBeenCalledWith({ code: 'c1', state: 's1' });
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().user?.id).toBe('u1');
    expect(sessionStorage.getItem('access_token')).toBe(validToken);
    expect(sessionStorage.getItem('login_return_to')).toBeNull();
  });

  it('falls back to the dashboard root without a stored return location', async () => {
    exchangeMock.mockResolvedValue({ data: { access_token: validToken, expires_in: 900 } });

    renderCallbackRoute('/auth/callback?code=c1&state=s1');

    expect(await screen.findByText('HOME PAGE')).toBeInTheDocument();
  });

  it('renders a retryable error when the exchange fails', async () => {
    exchangeMock.mockRejectedValueOnce(new Error('code already used'));

    renderCallbackRoute('/auth/callback?code=c1&state=s1');

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/Sign-in could not be completed/i)).toBeInTheDocument();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(exchangeMock).toHaveBeenCalledTimes(1);

    exchangeMock.mockResolvedValue({ data: { access_token: validToken, expires_in: 900 } });
    fireEvent.click(screen.getByRole('button', { name: 'Retry sign-in' }));

    await waitFor(() => expect(useAuthStore.getState().isAuthenticated).toBe(true));
    expect(exchangeMock).toHaveBeenCalledTimes(2);
  });

  it('shows an error without exchanging when the code is missing', () => {
    renderCallbackRoute('/auth/callback');

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/missing the authorization code/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry sign-in' })).toBeNull();
    expect(exchangeMock).not.toHaveBeenCalled();
  });

  it('exchanges the code only once under StrictMode double-mount', async () => {
    exchangeMock.mockResolvedValue({ data: { access_token: validToken, expires_in: 900 } });

    renderCallback(
      <StrictMode>
        <AuthCallback />
      </StrictMode>,
    );

    expect(await screen.findByText('HOME PAGE')).toBeInTheDocument();
    expect(exchangeMock).toHaveBeenCalledTimes(1);
  });
});

