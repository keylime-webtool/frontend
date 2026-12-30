export const ALERT_SEVERITY_COLORS: Record<string, string> = {
  critical: '#ea4335',
  warning: '#f9ab00',
  info: '#1a73e8',
};

export const ALERT_STATE_COLORS: Record<string, string> = {
  new: 'var(--alert-severity-critical)',
  acknowledged: 'var(--alert-severity-warning)',
  under_investigation: 'var(--alert-pcr-change)',
  resolved: '#34a853',
  dismissed: '#9e9e9e',
};

export const ALERT_TYPE_COLORS: Record<string, string> = {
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

export const ALERT_FALLBACK_COLOR = '#bdbdbd';

export const ATTESTATION_COLORS = {
  successful: '#34a853',
  failed: '#ea4335',
  timed_out: '#ff6d00',
} as const;

export const AGENT_STATE_COLORS: Record<string, string> = {
  GET_QUOTE: '#34a853',
  GET_QUOTE_RETRY: '#f9ab00',
  PROVIDE_V: '#4285f4',
  PROVIDE_V_RETRY: '#f9ab00',
  REGISTERED: '#a0c4ff',
  FAILED: '#ea4335',
  TERMINATED: '#9e9e9e',
  INVALID_QUOTE: '#d93025',
  TENANT_FAILED: '#c62828',
  PASS: '#34a853',
  FAIL: '#ea4335',
  PENDING: '#f9ab00',
  TIMEOUT: '#ff6d00',
  UNKNOWN: '#bdbdbd',
};
