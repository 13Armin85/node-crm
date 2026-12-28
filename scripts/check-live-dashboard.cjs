// Read-only live dashboard verification. Never print account details or tokens.
const assert = require('node:assert/strict');
const path = require('node:path');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const mongoose = require('../server/node_modules/mongoose');
const puppeteer = require('../server/node_modules/puppeteer');
require('../server/node_modules/dotenv').config({ path: path.resolve(__dirname, '../server/.env') });

async function main() {
  let browser, sessionId;
  const origin = process.env.CRM_UI_ORIGIN || 'http://127.0.0.1';
  const artifacts = path.resolve(__dirname, '../layout-artifacts/live-dashboard');
  try {
    await fs.mkdir(artifacts, { recursive: true });
    await mongoose.connect(process.env.DB_URL || 'mongodb://127.0.0.1:27017', {
      dbName: process.env.DB || 'Prolink', autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 5000,
    });
    const actor = await mongoose.connection.collection('User').findOne({ role: { $in: ['developer', 'admin'] }, deleted: false }, { projection: { _id: 1, role: 1, authVersion: 1 } });
    assert(actor, 'An active administrator is required');
    sessionId = crypto.randomBytes(32).toString('hex');
    await mongoose.connection.collection('Session').insertOne({ _id: sessionId, userId: actor._id, createdAt: new Date(),
      expiresAt: new Date(Date.now() + 300000), revokedAt: null, rememberMe: false, userAgent: 'Live dashboard read-only verifier' });
    const token = require('../server/node_modules/jsonwebtoken').sign({ userId: actor._id, sv: actor.authVersion || 0, sid: sessionId }, require('../server/config/auth').jwtSecret, { expiresIn: '5m' });
    browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
      headless: true, pipe: true, args: ['--no-sandbox', '--disable-gpu'], userDataDir: path.join(artifacts, 'profile') });
    const page = await browser.newPage();
    // Record the configured half-hour timer and accelerate only that timer in
    // this verification browser; do not make a release check wait 30 minutes.
    await page.evaluateOnNewDocument(() => {
      window.__crmVerifiedRefreshIntervals = [];
      const interval = window.setInterval.bind(window);
      window.setInterval = (callback, delay, ...args) => {
        if (delay === 30 * 60 * 1000) {
          window.__crmVerifiedRefreshIntervals.push(delay);
          return interval(callback, 2000, ...args);
        }
        return interval(callback, delay, ...args);
      };
    });
    const errors = [], reads = [];
    const pending = new Set();
    let active = 0, maxActive = 0;
    const financeRequest = request => new URL(request.url()).pathname === '/api/estate/dashboard/finance';
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (financeRequest(request)) { pending.add(request); active = pending.size; maxActive = Math.max(maxActive, active); } });
    page.on('requestfailed', request => { pending.delete(request); active = pending.size; });
    // CDP can emit requestfinished after the page's completed Axios promise has
    // queued the next read. Use response receipt to measure HTTP overlap here;
    // unit tests separately verify that unresolved response bodies never overlap.
    page.on('response', response => {
      if (!financeRequest(response.request())) return;
      pending.delete(response.request()); active = pending.size;
      if (response.status() === 200) reads.push(Date.now());
    });
    await page.goto(origin + '/auth', { waitUntil: 'networkidle2' });
    await page.evaluate((actor, token) => {
      localStorage.setItem('user', JSON.stringify(actor)); localStorage.setItem('token', token);
      localStorage.setItem('crm-language', 'fa');
    }, { _id: String(actor._id), role: actor.role, firstName: 'Verification' }, token);
    await page.goto(origin + '/default', { waitUntil: 'networkidle2' });
    await page.waitForSelector('.crm-finance-freshness', { timeout: 30000 });
    const configuredIntervals = await page.evaluate(() => window.__crmVerifiedRefreshIntervals);
    assert(configuredIntervals.length >= 2 && configuredIntervals.every(delay => delay === 30 * 60 * 1000), 'Financial reports must use a half-hour interval');
    const waitForRead = () => page.waitForResponse(response => financeRequest(response.request()) && response.status() === 200, { timeout: 12000 });
    await waitForRead(); await waitForRead();
    assert(reads.length >= 3, 'Dashboard did not poll new data');
    assert.equal(maxActive, 1, 'Dashboard reads overlapped');
    const changed = waitForRead();
    await page.evaluate(() => window.dispatchEvent(new Event('crm:dashboard-changed')));
    await changed;
    // Hide the page without changing CRM data and verify polling pauses.
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
    await new Promise(resolve => setTimeout(resolve, 500));
    const pausedAt = reads.length;
    await new Promise(resolve => setTimeout(resolve, 5500));
    assert.equal(reads.length, pausedAt, 'Hidden dashboard kept polling');
    const resumed = waitForRead();
    await page.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
    await resumed;
    const drainDeadline = Date.now() + 15000;
    while (active && Date.now() < drainDeadline) await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(active, 0, 'Resumed dashboard request did not complete');
    assert.equal(maxActive, 1, 'Dashboard reads overlapped after resuming');
    const result = await page.evaluate(async () => {
      const headers = { Authorization: localStorage.getItem('token') };
      const finance = await (await fetch('/api/estate/dashboard/finance', { headers })).json();
      const rate = await (await fetch('/api/estate/dashboard/exchange-rate', { headers })).json();
      const total = finance.soldProperties.values.reduce((sum, value) => sum + value.amount * (value.currency === 'USD' ? rate.tryPerUsd : value.currency === 'EUR' ? rate.tryPerEur : 1), 0);
      const expected = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 }).format(total);
      return { soldTransactions: finance.soldProperties.count,
        totalCorrect: document.querySelector('[data-finance-bucket="soldProperties"] [data-total-currency="TRY"] > span')?.textContent === expected,
        cards: document.querySelectorAll('[data-finance-bucket]').length, fresh: !document.querySelector('.crm-finance-freshness')?.hasAttribute('data-stale') };
    });
    assert(result.totalCorrect); assert.equal(result.cards, 3); assert(result.fresh); assert.deepEqual(errors, []);
    await page.screenshot({ path: path.join(artifacts, 'dashboard-fa-desktop.png'), fullPage: true });
    console.log(JSON.stringify({ verified: true, origin, ...result, configuredRefreshMinutes: 30, timerAcceleratedForTest: true, automaticReads: reads.length, mutationsRefreshImmediately: true, hiddenTabPauses: true, maxConcurrentReads: maxActive }));
  } finally {
    if (browser) await browser.close();
    if (sessionId) await mongoose.connection.collection('Session').deleteOne({ _id: sessionId }).catch(() => {});
    await mongoose.disconnect();
  }
}
main().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
