import { create } from 'zustand';

/**
 * Live connection state of the notifications WebSocket, published by
 * `NotificationProvider` from the `connected` flag of `useWebSocket`.
 * `null` means no socket is expected (anonymous session or Direct Mode,
 * where polling is the only transport); `false` means a socket that
 * should exist is currently down.
 */
interface WebSocketConnectionState {
  connected: boolean | null;
  setConnected: (connected: boolean | null) => void;
}

export const useWebSocketConnectionStore = create<WebSocketConnectionState>((set) => ({
  connected: null,
  setConnected: (connected) => set({ connected }),
}));

export function useWebSocketConnected(): boolean | null {
  return useWebSocketConnectionStore((state) => state.connected);
}
