/* eslint-disable testing-library/no-node-access, testing-library/no-unnecessary-act -- Verify refresh scheduling and stale response handling. */
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import useLiveDashboardQuery, { DASHBOARD_REFRESH_MS } from './useLiveDashboardQuery';
import { DASHBOARD_CHANGED_EVENT, DASHBOARD_STORAGE_KEY, notifyDashboardChanged } from './dashboardEvents';
import { getApi } from './api';

jest.mock('./api', () => ({ getApi: jest.fn() }));
let container, state;
const visibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');
const online = Object.getOwnPropertyDescriptor(navigator, 'onLine');
function Probe({ path }) { state = useLiveDashboardQuery(path); return <span>{JSON.stringify(state.data)}</span>; }
const render = (path = 'api/estate/dashboard/finance') => act(async () => { ReactDOM.render(<Probe path={path} />, container); });
const tick = () => act(async () => { jest.advanceTimersByTime(DASHBOARD_REFRESH_MS); });
beforeEach(() => {
  jest.useFakeTimers(); getApi.mockReset();
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  container = document.createElement('div'); document.body.appendChild(container);
});
afterEach(() => {
  act(() => { ReactDOM.unmountComponentAtNode(container); }); container.remove();
  if (visibility) Object.defineProperty(document, 'visibilityState', visibility); else delete document.visibilityState;
  if (online) Object.defineProperty(navigator, 'onLine', online); else delete navigator.onLine;
  localStorage.clear(); jest.useRealTimers();
});

test('new sales refresh every half hour without blanking the current cards or polling at five seconds', async () => {
  getApi.mockResolvedValueOnce({ status: 200, data: { sales: 5 } });
  await render(); expect(state.data).toEqual({ sales: 5 });
  let resolve;
  getApi.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  await act(async () => { jest.advanceTimersByTime(5000); });
  expect(getApi).toHaveBeenCalledTimes(1);
  await act(async () => { jest.advanceTimersByTime(30 * 60 * 1000 - 5000); });
  expect(getApi).toHaveBeenCalledTimes(2);
  expect(state.busy).toBe(false); expect(state.data.sales).toBe(5);
  await act(async () => resolve({ status: 200, data: { sales: 6 } }));
  expect(state.data.sales).toBe(6); expect(state.updatedAt).toBeInstanceOf(Date);
  await act(async () => { ReactDOM.unmountComponentAtNode(container); });
  await tick(); expect(getApi).toHaveBeenCalledTimes(2);
});

test('local mutations, other tabs and returning online refresh immediately; hidden/offline tabs pause', async () => {
  getApi.mockResolvedValue({ status: 200, data: { sales: 1 } }); await render();
  await act(async () => notifyDashboardChanged()); expect(getApi).toHaveBeenCalledTimes(2);
  expect(localStorage.getItem(DASHBOARD_STORAGE_KEY)).toBeTruthy();
  await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: DASHBOARD_STORAGE_KEY, newValue: 'changed' })));
  expect(getApi).toHaveBeenCalledTimes(3);
  Object.defineProperty(document, 'visibilityState', { value: 'hidden' });
  await tick(); await act(async () => window.dispatchEvent(new Event('focus')));
  expect(getApi).toHaveBeenCalledTimes(3);
  Object.defineProperty(document, 'visibilityState', { value: 'visible' });
  await act(async () => document.dispatchEvent(new Event('visibilitychange')));
  expect(getApi).toHaveBeenCalledTimes(4);
  Object.defineProperty(navigator, 'onLine', { value: false }); await tick();
  expect(getApi).toHaveBeenCalledTimes(4);
  Object.defineProperty(navigator, 'onLine', { value: true });
  await act(async () => window.dispatchEvent(new Event('online')));
  expect(getApi).toHaveBeenCalledTimes(5);
});

test('slow requests never overlap; a mutation queues one fresh read after the pending request', async () => {
  let resolve;
  getApi.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  getApi.mockResolvedValue({ status: 200, data: { sales: 9 } });
  await render(); await tick(); await tick(); expect(getApi).toHaveBeenCalledTimes(1);
  await act(async () => {
    window.dispatchEvent(new Event(DASHBOARD_CHANGED_EVENT));
    window.dispatchEvent(new Event(DASHBOARD_CHANGED_EVENT));
    resolve({ status: 200, data: { sales: 1 } });
  });
  expect(getApi).toHaveBeenCalledTimes(2); expect(state.data.sales).toBe(9);
});

test('temporary failures retain marked old data and retries recover; denied access removes the old data', async () => {
  getApi.mockResolvedValueOnce({ status: 200, data: { sales: 5 } }); await render();
  getApi.mockRejectedValueOnce(new Error('offline')); await tick();
  expect(state.data.sales).toBe(5); expect(state.error).toBe(true);
  getApi.mockResolvedValueOnce({ status: 200, data: { sales: 8 } }); await tick();
  expect(state.data.sales).toBe(8); expect(state.error).toBe(false);
  getApi.mockResolvedValueOnce({ status: 403 }); await tick();
  expect(state.data).toBeNull(); expect(state.error).toBe(true);
});

test('a late response from the previous period cannot overwrite the selected period', async () => {
  let resolve;
  getApi.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  getApi.mockResolvedValue({ status: 200, data: { period: 'month' } });
  await render(); await render('api/estate/dashboard/finance?period=month');
  expect(state.data.period).toBe('month');
  await act(async () => resolve({ status: 200, data: { period: 'all' } }));
  expect(state.data.period).toBe('month'); await tick();
  expect(getApi.mock.calls.at(-1)[0]).toBe('api/estate/dashboard/finance?period=month');
});
