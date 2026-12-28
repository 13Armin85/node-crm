const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const { createReportLoader } = require('../services/liveDashboardReports');

test('dashboard modules update inside the same HTTP process and invalid edits preserve the last working pair', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-live-reports-'));
  const summary = path.join(directory, 'summary.cjs'), finance = path.join(directory, 'finance.cjs');
  let revision = 0;
  const write = (filename, source) => {
    fs.writeFileSync(filename, source);
    const date = new Date(Date.now() + (++revision) * 1000);
    fs.utimesSync(filename, date, date);
  };
  write(summary, 'exports.factor = 2; exports.report = () => ({ version: 1 });');
  write(finance, "const {factor} = require('./summary.cjs'); exports.report = req => ({ value: Number(req.query.sales) * factor });");
  const warnings = [];
  const load = createReportLoader({ summary: { filename: summary, exportName: 'report' }, finance: { filename: finance, exportName: 'report' } }, warning => warnings.push(warning));
  const app = express();
  app.get('/finance', (req, res) => res.json(load('finance')(req)));
  const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  t.after(async () => {
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    delete require.cache[summary]; delete require.cache[finance];
    assert(path.isAbsolute(directory) && directory.startsWith(path.join(os.tmpdir(), 'crm-live-reports-')));
    fs.rmSync(directory, { recursive: true, force: true });
  });
  const get = async () => (await fetch('http://127.0.0.1:' + server.address().port + '/finance?sales=5')).json();
  assert.deepEqual(await get(), { value: 10 });
  const original = load('finance');
  assert.equal(load('finance'), original);
  write(summary, 'exports.factor = 3; exports.report = () => ({ version: 2 });');
  assert.deepEqual(await get(), { value: 15 });
  // An in-flight request can finish using the previous valid function.
  assert.deepEqual(original({ query: { sales: 5 } }), { value: 10 });
  write(finance, 'invalid JavaScript ((((');
  assert.deepEqual(await get(), { value: 15 }); assert.deepEqual(await get(), { value: 15 });
  assert.equal(warnings.length, 1);
  write(finance, 'exports.report = null;');
  assert.deepEqual(await get(), { value: 15 });
  write(finance, "const {factor} = require('./summary.cjs'); exports.report = req => ({ value: Number(req.query.sales) * factor + 1 });");
  assert.deepEqual(await get(), { value: 16 });
  assert.throws(() => load('../../user'), /Unknown dashboard report/);
});
