import type { Severity } from './severity';

export type KeylimeNotificationType = 'revocation' | 'comm_error';

export interface NotificationRecord {
  id: string;
  keylime_type: KeylimeNotificationType;
  agent_id: string;
  event_id?: string | null;
  severity_label?: string | null;
  context?: Record<string, unknown> | null;
  meta_data?: string | null;
  source_channel: 'zeromq' | 'webhook';
  event_time: string;
  received_at: string;
  signature_valid: boolean;
  dedup_key: string;
  read_at?: string | null;
  severity: Severity;
}

export interface NotificationListParams {
  agent_id?: string;
  type?: string;
  severity?: string;
  page?: number;
  per_page?: number;
  read?: boolean;
}

/**
 * SDD 3.3.9/3.4.3 NotificationFilter — mirrors GET /api/alerts/notifications? severity/keylime_type/agent_id
 * @example { severity: "critical" } or { all: true, filter: { severity: "critical" } }
 */
export interface NotificationFilter {
  severity?: Severity;
  keylime_type?: KeylimeNotificationType;
  /** UUID string when present — matches GET ?agent_id= (SDD 3.4.3) */
  agent_id?: string;
}

/**
 * SDD 3.3.9 BulkMarkReadRequest — exactly one variant, empty ids→400, unknown fields→400 deny_unknown_fields
 * @example { ids: ["uuid-1"] } or { all: true, filter: { severity: "critical" } }
 * BE tolerant: `all` optional on wire, defaults false via #[serde(default)], so {ids:[...]} validates alone
 */
export type BulkMarkReadRequest = { ids: string[] } | { all: true; filter?: NotificationFilter };

export interface BulkMarkReadResponse {
  updated: number;
  already_read: number;
}
