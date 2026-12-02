import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { Login } from '../Login';
import { useAuthStore } from '@/store/authStore';

const loginMock = vi.fn();
vi.mock('@/api/auth', () => ({
  authApi: {
    login: (...args: unknown[]) => loginMock(...args),
  },
}));

function renderLogin(path = '/login') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<div>HOME PAGE</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

function stubWindowLocation(): ReturnType<typeof vi.fn> {
  const assign = vi.fn();
  Object.defineProperty(window, 'location', {
    value: { assign, href: 'http://localhost/' },
    configurable: true,
    writable: true,
  });
  return assign;
}

beforeEach(() => {
  loginMock.mockReset();
  sessionStorage.clear();
  useAuthStore.setState({ user: null, isAuthenticated: false });
});

describe('Login page', () => {
  it('renders the brand heading, the app logo, and the OIDC sign-in button', () => {
    renderLogin();
    expect(screen.getByText('Keylime Monitoring Dashboard')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Keylime logo' })).toHaveAttribute(
      'src',
      '/keylime-logo-transparent-background.svg',
    );
    expect(screen.getByRole('button', { name: 'Sign in with OIDC/SAML' })).toBeInTheDocument();
  });

  it('offers a way back to the dashboard for anonymous users', () => {
    renderLogin();
    const backLink = screen.getByRole('link', { name: 'Back to dashboard' });
    expect(backLink).toBeInTheDocument();
    expect(backLink.getAttribute('href')).toBe('/');
  });

  it('requests the redirect URL, stores the return target, and navigates to the IdP', async () => {
    loginMock.mockResolvedValue({
      data: { redirect_url: 'https://idp.example.com/authorize?client=x' },
    });
    const assign = stubWindowLocation();

    renderLogin('/login?returnTo=/agents?q=1');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with OIDC/SAML' }));

    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith('https://idp.example.com/authorize?client=x'),
    );
    expect(loginMock).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem('login_return_to')).toBe('/agents?q=1');
  });

  it('defaults the return target to the dashboard root', async () => {
    loginMock.mockResolvedValue({ data: { redirect_url: 'https://idp.example.com/authorize' } });
    stubWindowLocation();

    renderLogin();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with OIDC/SAML' }));

    await waitFor(() => expect(loginMock).toHaveBeenCalledTimes(1));
    expect(sessionStorage.getItem('login_return_to')).toBe('/');
  });

  it('shows an error and stays on the page when the login endpoint fails', async () => {
    loginMock.mockRejectedValue(new Error('IdP unreachable'));

    renderLogin();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with OIDC/SAML' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/Authentication service unavailable/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in with OIDC/SAML' })).toBeEnabled();
    // A failed sign-in must never leave an authenticated session behind.
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('redirects authenticated users to the dashboard', () => {
    useAuthStore.setState({ user: { id: '1', name: 'U', role: 'viewer' }, isAuthenticated: true });

    renderLogin();

    expect(screen.getByText('HOME PAGE')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign in with OIDC/SAML' })).toBeNull();
  });
});
