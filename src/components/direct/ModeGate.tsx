import { Navigate } from 'react-router';
import { useIsDirectMode } from '@/hooks/useConnectionMode';

interface DirectModeGateProps {
  children: React.ReactNode;
  /** When given, redirect here instead of rendering the unavailable state. */
  redirectTo?: string;
}

/**
 * FR-106: wraps backend-dependent routes. In Direct Mode the wrapped view
 * never mounts — deep links included — so its queries cannot fire.
 */
export function DirectModeGate({ children, redirectTo }: DirectModeGateProps) {
  const isDirectMode = useIsDirectMode();
  if (!isDirectMode) return <>{children}</>;
  if (redirectTo) return <Navigate to={redirectTo} replace />;
  return <UnavailableInDirectMode />;
}

export function UnavailableInDirectMode() {
  return (
    <div className="placeholder">
      <div className="placeholder__icon">&#x1F6E1;</div>
      <div className="placeholder__text">Unavailable in Direct Mode</div>
      <div className="placeholder__subtext">
        Direct Mode is active: the dashboard is connected directly to the Keylime Verifier
        and Registrar, and this view requires the webtool backend. Switch to Mock or
        Production in Settings to use it.
      </div>
    </div>
  );
}
