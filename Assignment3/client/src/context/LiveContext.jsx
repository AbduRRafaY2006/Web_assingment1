import { createContext, useContext, useEffect, useRef, useState } from 'react';

const LiveContext = createContext({ version: 0, connected: false, label: 'Reconnecting', last: null });

// One server-sent-events connection for the whole app. Every queue change bumps `version`,
// and views that depend on it refetch. Polling takes over if the stream drops.
export function LiveProvider({ children }) {
  const [state, setState] = useState({ version: 0, connected: false, label: 'Reconnecting', last: null });
  const connected = useRef(false);

  useEffect(() => {
    // Set at build time for hosts without long-lived connections (see vercel.json).
    if (import.meta.env.VITE_LIVE_MODE === 'polling') {
      const refresh = () => {
        if (!document.hidden) setState((s) => ({ ...s, version: s.version + 1 }));
      };
      setState((s) => ({ ...s, connected: true, label: 'Auto-refresh' }));
      const timer = setInterval(refresh, 5_000);
      document.addEventListener('visibilitychange', refresh);
      return () => {
        clearInterval(timer);
        document.removeEventListener('visibilitychange', refresh);
      };
    }

    const source = new EventSource('/api/events');
    const setConnected = (value) => {
      connected.current = value;
      setState((s) => ({ ...s, connected: value, label: value ? 'Live' : 'Reconnecting' }));
    };
    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);
    source.addEventListener('queue', (e) => {
      const last = JSON.parse(e.data);
      setState((s) => ({ ...s, version: s.version + 1, last }));
    });
    const poll = setInterval(() => {
      if (!connected.current) setState((s) => ({ ...s, version: s.version + 1 }));
    }, 10_000);
    return () => {
      source.close();
      clearInterval(poll);
    };
  }, []);

  return <LiveContext.Provider value={state}>{children}</LiveContext.Provider>;
}

export function useLive() {
  return useContext(LiveContext);
}
