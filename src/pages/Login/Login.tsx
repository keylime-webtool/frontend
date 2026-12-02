import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { authApi } from '@/api/auth';
import { saveReturnTo } from '@/auth/session';
import { useAuthStore } from '@/store/authStore';

export function Login() {
  const [searchParams] = useSearchParams();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [error, setError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const handleSignIn = async () => {
    setSigningIn(true);
    setError(null);
    // Remember where to bring the user back to after the OIDC round-trip.
    saveReturnTo(searchParams.get('returnTo') ?? '/');
    try {
      const { data } = await authApi.login();
      // redirect_url is opaque (SR-001): the backend owns all IdP URLs.
      window.location.assign(data.redirect_url);
    } catch {
      setSigningIn(false);
      setError('Authentication service unavailable. Please try again later.');
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
        background: 'var(--color-bg)',
      }}
    >
      <div
        style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-lg)',
          padding: '48px',
          width: '100%',
          maxWidth: '420px',
          textAlign: 'center',
          boxShadow: 'var(--shadow-md)',
        }}
      >
        <img
          src="/keylime-logo-transparent-background.svg"
          alt="Keylime logo"
          style={{
            width: '48px',
            height: '48px',
            borderRadius: '50%',
            objectFit: 'cover',
            display: 'block',
            margin: '0 auto 24px',
          }}
        />
        <h1 style={{ fontSize: '24px', fontWeight: 700, marginBottom: '8px' }}>
          Keylime Monitoring Dashboard
        </h1>
        <p
          style={{
            color: 'var(--color-text-secondary)',
            fontSize: '14px',
            marginBottom: '32px',
          }}
        >
          Sign in with your identity provider to access the attestation monitoring platform.
        </p>

        {error ? (
          <p role="alert" style={{ color: 'var(--color-danger, #c9190b)', fontSize: '13px', marginBottom: '16px' }}>
            {error}
          </p>
        ) : null}

        <button
          onClick={handleSignIn}
          disabled={signingIn}
          style={{
            width: '100%',
            padding: '12px',
            background: 'var(--color-primary)',
            color: 'white',
            border: 'none',
            borderRadius: 'var(--radius-md)',
            fontSize: '15px',
            fontWeight: 600,
            marginBottom: '12px',
            cursor: signingIn ? 'default' : 'pointer',
          }}
        >
          {signingIn ? 'Redirecting to the identity provider…' : 'Sign in with OIDC/SAML'}
        </button>

        {/* SR-001: anonymous users keep read-only access to the dashboard. */}
        <Link
          to="/"
          style={{
            display: 'block',
            marginTop: '16px',
            fontSize: '13px',
            color: 'var(--color-primary)',
          }}
        >
          Back to dashboard
        </Link>

        <p style={{ marginTop: '24px', fontSize: '12px', color: 'var(--color-text-secondary)' }}>
          Keylime remote attestation fleet monitoring
        </p>
      </div>
    </div>
  );
}
