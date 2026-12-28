import { useEffect, useRef, useState } from 'react';
import { getApi } from './api';
import { DASHBOARD_CHANGED_EVENT, DASHBOARD_STORAGE_KEY } from './dashboardEvents';

export const DASHBOARD_REFRESH_MS = 30 * 60 * 1000;
const empty = path => ({ path, data: null, busy: true, error: false, updatedAt: null });

// Every response is a fresh, permission-scoped API read. Hidden/offline pages
// pause polling; changes in this tab or another tab refresh immediately.
export default function useLiveDashboardQuery(path, onData) {
  const [state, setState] = useState(() => empty(path));
  const callback = useRef(onData);
  callback.current = onData;
  useEffect(() => {
    let active = true, running = false, dirty = false;
    const available = () => document.visibilityState !== 'hidden' && navigator.onLine !== false;
    const refresh = async (afterMutation = false) => {
      if (!active || !available()) return;
      if (running) { if (afterMutation) dirty = true; return; }
      running = true;
      try {
        const result = await getApi(path);
        if (!active || dirty) return;
        if (result?.status === 200) {
          setState({ path, data: result.data, busy: false, error: false, updatedAt: new Date() });
          callback.current?.(result.data);
        } else {
          setState(previous => ({ ...(previous.path === path && ![401, 403].includes(result?.status) ? previous : empty(path)), busy: false, error: true }));
        }
      } catch {
        if (active && !dirty) setState(previous => ({ ...(previous.path === path ? previous : empty(path)), busy: false, error: true }));
      } finally {
        running = false;
        if (active && dirty) { dirty = false; refresh(); }
      }
    };
    const changed = () => refresh(true);
    const resumed = () => refresh();
    const stored = event => { if (event.key === DASHBOARD_STORAGE_KEY) changed(); };
    refresh();
    const timer = window.setInterval(resumed, DASHBOARD_REFRESH_MS);
    window.addEventListener(DASHBOARD_CHANGED_EVENT, changed);
    window.addEventListener('storage', stored);
    window.addEventListener('focus', resumed);
    window.addEventListener('online', resumed);
    document.addEventListener('visibilitychange', resumed);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener(DASHBOARD_CHANGED_EVENT, changed);
      window.removeEventListener('storage', stored);
      window.removeEventListener('focus', resumed);
      window.removeEventListener('online', resumed);
      document.removeEventListener('visibilitychange', resumed);
    };
  }, [path]);
  return state.path === path ? state : empty(path);
}
