import './common.css';

export type BadgeVariant = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

interface StatusBadgeProps {
  label: string;
  variant?: BadgeVariant;
}

const VARIANT_MAP: Record<string, BadgeVariant> = {
  // Agent states — keyed by the lowercase of the canonical UPPERCASE
  // names (constants/keylimeStates.ts). The legacy collapsed 'retry'
  // value is gone: retries arrive as GET_QUOTE_RETRY / PROVIDE_V_RETRY.
  get_quote: 'success',
  get_quote_retry: 'warning',
  provide_v: 'success',
  provide_v_retry: 'warning',
  registered: 'info',
  start: 'info',
  saved: 'info',
  failed: 'danger',
  terminated: 'neutral',
  invalid_quote: 'danger',
  tenant_failed: 'danger',
  // Service status
  up: 'success',
  down: 'danger',
  high_load: 'warning',
  not_configured: 'neutral',
  // Alert severity
  critical: 'danger',
  warning: 'warning',
  info: 'info',
  // Push-mode agent states
  pending: 'warning',
  timeout: 'warning',
  // Certificate expiry categories
  warning_90d: 'info',
  warning_30d: 'warning',
  critical_7d: 'danger',
  critical_1d: 'danger',
  // Generic
  pass: 'success',
  fail: 'danger',
  valid: 'success',
  invalid: 'danger',
  expired: 'danger',
  unknown: 'neutral',
};

export function StatusBadge({ label, variant }: StatusBadgeProps) {
  const safeLabel = label ?? '--';
  const resolvedVariant = variant || VARIANT_MAP[safeLabel.toLowerCase()] || 'neutral';

  return (
    <span className={`status-badge status-badge--${resolvedVariant}`}>
      {safeLabel}
    </span>
  );
}
