const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { nextWeeklyRun, startWeeklyBackup, writeJson, readJson } = require('../services/databaseBackup');

test('weekly backups run next Sunday at 03:00 local time, including the Sunday boundary', () => {
  for (const date of [new Date(2026, 10, 26, 15), new Date(2026, 10, 29, 2, 59), new Date(2026, 10, 29, 3), new Date(2027, 2, 13, 12)]) {
    const next = nextWeeklyRun(date);
    assert(next > date); assert.equal(next.getDay(), 0); assert.equal(next.getHours(), 3); assert.equal(next.getMinutes(), 0);
    assert(next - date <= 8 * 86400000);
  }
  assert.equal(nextWeeklyRun(new Date(2026, 10, 29, 3)).getDate(), 6);
});
test('scheduler catches a missed weekly run after restart and records only a verified success', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'crm-backup-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const configFile = path.join(root, 'config.json'), stateFile = path.join(root, 'state.json');
  await writeJson(configFile, { enabled: true });
  await writeJson(stateFile, { nextRun: new Date(Date.now() - 86400000).toISOString() });
  const timers = [];
  const setTimer = (callback, delay) => { const timer = { callback, delay, unref() {} }; timers.push(timer); return timer; };
  let attempts = 0;
  const stop = await startWeeklyBackup({ configFile, stateFile, setTimer, clearTimer() {}, logger: { info() {}, error() {} }, runBackup: async () => {
    attempts++; if (attempts === 1) throw new Error('temporary failure'); return { directory: 'verified-backup' };
  } });
  assert.equal(timers[0].delay, 1000);
  await timers[0].callback();
  assert.equal((await readJson(stateFile)).lastSuccess, undefined);
  assert(timers[1].delay > 3590000 && timers[1].delay <= 3600000);
  await timers[1].callback();
  const state = await readJson(stateFile);
  assert(state.lastSuccess); assert.equal(state.directory, 'verified-backup'); assert(new Date(state.nextRun) > new Date());
  stop(); await timers[2].callback(); assert.equal(attempts, 2);
});
