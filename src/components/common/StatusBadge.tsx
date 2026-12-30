import './common.css';

export type BadgeVariant = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

interface StatusBadgeProps {
  label: string;
  variant?: BadgeVariant;
  severity?: 'critical' | 'warning' | 'info';
}

const VARIANT_MAP: Record<string, BadgeVariant> = {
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
  up: 'success',
  down: 'danger',
  high_load: 'warning',
  not_configured: 'neutral',
  critical: 'danger',
  warning: 'warning',
  info: 'info',
  pending: 'warning',
  timeout: 'warning',
  warning_90d: 'info',
  warning_30d: 'warning',
  critical_7d: 'danger',
  critical_1d: 'danger',
  pass: 'success',
  fail: 'danger',
  valid: 'success',
  invalid: 'danger',
  expired: 'danger',
  unknown: 'neutral',
};

const ALERT_TYPE_TOKEN: Record<string, string> = {
  attestation_failure: 'var(--alert-attestation-failure)',
  cert_expiry: 'var(--alert-cert-expiry)',
  policy_violation: 'var(--alert-policy-violation)',
  pcr_change: 'var(--alert-pcr-change)',
  service_down: 'var(--alert-service-down)',
  rate_limit: 'var(--alert-rate-limit)',
  clock_skew: 'var(--alert-clock-skew)',
  agent_unresponsive: 'var(--alert-agent-unresponsive)',
  threshold_breach: 'var(--alert-threshold-breach)',
};

const ALERT_TYPE_ICON: Record<string, string> = {
  attestation_failure: '🛡️',
  cert_expiry: '📜',
  policy_violation: '⚖️',
  pcr_change: '🔀',
  service_down: '⛔',
  rate_limit: '🚦',
  clock_skew: '🕒',
  agent_unresponsive: '👻',
  threshold_breach: '📈',
};

export function StatusBadge({ label, variant, severity }: StatusBadgeProps) {
  const safeLabel = label ?? '--';
  const lower = safeLabel.toLowerCase();
  const typeToken = ALERT_TYPE_TOKEN[lower];
  const typeIcon = ALERT_TYPE_ICON[lower];

  if (typeToken) {
    const isWarning = severity === 'warning';
    const isInfo = severity === 'info';
    const style: React.CSSProperties = isInfo
      ? {
          background: 'transparent',
          color: typeToken,
          border: `1px solid ${typeToken}`,
        }
      : isWarning
        ? {
            background: typeToken,
            color: '#fff',
            opacity: 0.85,
            border: `2px solid ${typeToken}`,
          }
        : {
            background: typeToken,
            color: '#fff',
          };
    // Ensure high contrast is preserved in dark mode via CSS variable itself
    return (
      <span className="status-badge" style={style} role="status" aria-label={`${safeLabel} ${severity ?? ''}`.trim()}>
        {typeIcon && (
          <span aria-hidden="true" style={{ marginRight: 4 }}>
            {typeIcon}
          </span>
        )}
        {safeLabel}
      </span>
    );
  }

  const resolvedVariant = variant || VARIANT_MAP[lower] || 'neutral';
  return (
    <span className={`status-badge status-badge--${resolvedVariant}`}>
      {safeLabel}
    </span>
  );
}
