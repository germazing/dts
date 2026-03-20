/**
 * WebSocket hook — manages the connection to the backend.
 * Handles reconnection logic, message parsing, and cleanup.
 */

import { useEffect, useRef, useCallback, useState } from 'react';

// In dev (Vite on :5173), connect explicitly to the backend port.
// In production, the frontend is served by the backend itself, so use
// the same host/port the page was loaded from (supports wss:// behind ALB).
const WS_URL = import.meta.env.VITE_WS_URL
  ?? (import.meta.env.DEV
    ? `ws://${window.location.hostname}:3001`
    : `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}`);

export function useWebSocket(onMessage) {
  const wsRef = useRef(null);
  const onMessageRef = useRef(onMessage);
  const reconnectTimerRef = useRef(null);
  const [isConnected, setIsConnected] = useState(false);
  const [connectionError, setConnectionError] = useState(null);

  // Keep onMessage ref up to date without re-running the effect
  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      setIsConnected(true);
      setConnectionError(null);
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        onMessageRef.current?.(data);
      } catch (e) {
        console.error('[WS] Failed to parse message:', e);
      }
    };

    ws.onclose = () => {
      setIsConnected(false);
      // Auto-reconnect after 2s
      reconnectTimerRef.current = setTimeout(connect, 2000);
    };

    ws.onerror = () => {
      setConnectionError('Unable to connect to backend. Is it running on port 3001?');
    };
  }, []);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, [connect]);

  const send = useCallback((data) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(data));
      return true;
    }
    return false;
  }, []);

  return { send, isConnected, connectionError };
}
