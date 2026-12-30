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

export interface NotificationFilter {
  severity?: Severity;
  keylime_type?: KeylimeNotificationType;
  agent_id?: string;
}

export type BulkMarkReadRequest = { ids: string[] } | { all: true; filter?: NotificationFilter };

export interface BulkMarkReadResponse {
  updated: number;
  already_read: number;
}
