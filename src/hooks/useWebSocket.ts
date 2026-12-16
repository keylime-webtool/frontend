import { useEffect, useRef, useState } from 'react';

// Match the WebSocket scheme to the serving protocol: the dashboard is
// served over HTTPS in production, and a hard-coded `ws://` URL is blocked
// by the CSP (`connect-src 'self' wss:`) and rejected by the TLS-only
// reverse proxy, crashing the app in Firefox (NS_ERROR_CONTENT_BLOCKED).
const WS_BASE_URL =
  import.meta.env.VITE_WS_URL ||
  `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/ws`;

const INITIAL_RECONNECT_DELAY_MS = 1000;
const MAX_RECONNECT_DELAY_MS = 30000;
const BACKOFF_MULTIPLIER = 2;

interface UseWebSocketOptions {
  channel: string;
  onMessage: (data: unknown) => void;
  enabled?: boolean;
}

export function useWebSocket({ channel, onMessage, enabled = true }: UseWebSocketOptions) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const retryCountRef = useRef(0);
  const onMessageRef = useRef(onMessage);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    if (!enabled) return;

    function connect() {
      const token = sessionStorage.getItem('access_token');
      // Backend contract (SDD 3.4.4): a single `/ws/events` endpoint where
      // `token` authenticates the upgrade and `channel` pre-subscribes.
      const params = new URLSearchParams({ channel });
      if (token) params.set('token', token);
      const url = `${WS_BASE_URL}/events?${params.toString()}`;

      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        retryCountRef.current = 0;
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          onMessageRef.current(data);
        } catch {
          onMessageRef.current(event.data);
        }
      };

      ws.onclose = () => {
        setConnected(false);
        const delay = Math.min(INITIAL_RECONNECT_DELAY_MS * BACKOFF_MULTIPLIER ** retryCountRef.current, MAX_RECONNECT_DELAY_MS);
        retryCountRef.current += 1;
        reconnectTimeoutRef.current = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();

    return () => {
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      wsRef.current?.close();
    };
  }, [channel, enabled]);

  return { connected };
}
