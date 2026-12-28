export const DASHBOARD_CHANGED_EVENT = 'crm:dashboard-changed';
export const DASHBOARD_STORAGE_KEY = 'crm:dashboard-changed';

export function notifyDashboardChanged() {
  window.dispatchEvent(new Event(DASHBOARD_CHANGED_EVENT));
  try {
    localStorage.setItem(DASHBOARD_STORAGE_KEY, JSON.stringify({ at: Date.now(), nonce: Math.random() }));
  } catch (_) {}
}
