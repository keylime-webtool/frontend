import { useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useMutation } from '@tanstack/react-query';
import { authApi, type AuthCodeExchangeParams } from '@/api/auth';
import { consumeReturnTo } from '@/auth/session';
import { useAuthStore } from '@/store/authStore';

const EXCHANGE_FAILED_MESSAGE =
  'Sign-in could not be completed. The authorization code may have expired or already been used.';
const MISSING_PARAMS_MESSAGE =
  'The identity provider response is missing the authorization code. Please start the sign-in again.';

export function AuthCallback() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const login = useAuthStore((s) => s.login);
  // React 18 StrictMode mounts effects twice; the code may only be exchanged once.
  const exchangeInFlight = useRef(false);

  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const missingParams = !code || !state;

  const { mutate: exchangeCode, isPending, isError } = useMutation({
    mutationFn: (params: AuthCodeExchangeParams) => authApi.exchangeCode(params),
    onSuccess: ({ data }) => {
      login(data.access_token);
      navigate(consumeReturnTo(), { replace: true });
    },
    onError: () => {
      // Allow the user to retry the exchange with the same code.
      exchangeInFlight.current = false;
    },
  });

  useEffect(() => {
    if (!code || !state || exchangeInFlight.current) return;
    exchangeInFlight.current = true;
    exchangeCode({ code, state });
  }, [code, state, exchangeCode]);

  // Derived during render: a response without code/state is an error by definition.
  const error = missingParams ? MISSING_PARAMS_MESSAGE : isError ? EXCHANGE_FAILED_MESSAGE : null;

  const handleRetry = () => {
    if (code && state) {
      exchangeCode({ code, state });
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
        role={error ? 'alert' : undefined}
        aria-busy={isPending}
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
        <h1 style={{ fontSize: '20px', fontWeight: 700, marginBottom: '16px' }}>
          {error ? 'Sign-in failed' : 'Completing sign-in'}
        </h1>
        <p
          style={{
            color: 'var(--color-text-secondary)',
            fontSize: '14px',
            marginBottom: '24px',
          }}
        >
          {error ?? 'Waiting for the identity provider response…'}
        </p>
        {error ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {!missingParams && (
              <button
                onClick={handleRetry}
                disabled={isPending}
                style={{
                  width: '100%',
                  padding: '12px',
                  background: 'var(--color-primary)',
                  color: 'white',
                  border: 'none',
                  borderRadius: 'var(--radius-md)',
                  fontSize: '15px',
                  fontWeight: 600,
                  cursor: isPending ? 'default' : 'pointer',
                }}
              >
                Retry sign-in
              </button>
            )}
            <Link
              to="/login"
              style={{
                display: 'block',
                padding: '12px',
                background: 'var(--color-surface)',
                color: 'var(--color-text)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-md)',
                fontSize: '15px',
                fontWeight: 500,
                textDecoration: 'none',
              }}
            >
              Back to the sign-in page
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}
