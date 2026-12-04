// Production bundle with isolated fixtures: no live CRM requests or writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const puppeteer = require('../server/node_modules/puppeteer');
async function main() {
  const root = path.resolve(process.argv[2] || path.join(__dirname, '../layout-artifacts/full-names-build'));
  const artifacts = path.resolve(__dirname, '../layout-artifacts/full-names-ui');
  fs.mkdirSync(artifacts, { recursive: true });
  const actor = { _id: '100000000000000000000001', firstName: 'Test', lastName: 'Admin', role: 'admin', username: 'admin@example.test' };
  const fullName = '\u0639\u0644\u06cc \u06a9\u0631\u06cc\u0645\u06cc';
  const lead = { _id: '200000000000000000000001', leadName: '\u0639\u0644\u06cc', leadLastName: '\u06a9\u0631\u06cc\u0645\u06cc', leadStatus: 'active', createBy: actor };
  const snapshot = { leadId: lead._id, values: { leadName: lead.leadName, leadLastName: lead.leadLastName } };
  const contacts = [{ _id: '300000000000000000000001', firstName: 'Sara', lastName: 'Demir', fullName: 'Sara', createBy: actor._id },
    { _id: '300000000000000000000002', fullName: lead.leadName, convertedLeads: [snapshot], createBy: actor._id }];
  const deals = [{ _id: '400000000000000000000001', opportunityName: lead.leadName, convertedLeads: [snapshot], salesStage: 'Open', createBy: actor._id },
    { _id: '400000000000000000000002', opportunityName: 'Custom Villa Sale', convertedLeads: [snapshot], salesStage: 'Open', createBy: actor._id }];
  const field = (name, label = name, extra = {}) => ({ name, label: { en: label, fa: label }, type: 'text', kind: 'SYSTEM_FIELD', enabled: true, isView: true, isTableField: true, ...extra });
  const definitions = {
    Leads: { moduleName: 'Leads', fields: [field('leadName', 'Lead Name'), field('leadLastName', 'Last Name')] },
    Contacts: { moduleName: 'Contacts', fields: [field('fullName', 'Full Name'), field('firstName', 'First Name'), field('lastName', 'Last Name')] },
    Opportunities: { moduleName: 'Opportunities', fields: [field('opportunityName', 'Opportunity Name'), field('salesStage', 'Sales Stage', { type: 'select', options: [{ value: 'Open', label: { en: 'Open' } }] })] },
  };
  const api = (route, query) => {
    if (route === '/api/lead') return [lead];
    if (route === '/api/contact') return contacts;
    if (route === '/api/opportunity') return deals;
    if (route === '/api/custom-field') return Object.values(definitions).filter(definition => !query.get('moduleName') || definition.moduleName === query.get('moduleName')).map((definition, index) => ({ ...definition, _id: '50000000000000000000000' + index }));
    if (route.startsWith('/api/estate/definitions/')) return definitions[route.split('/').pop()] || { fields: [] };
    if (route.startsWith('/api/notification')) return { notifications: [], unreadCount: 0, hasMore: false };
    if (route === '/api/visibility/me') return { visibility: {}, accessibleModules: [] };
    if (route === '/api/user') return { user: [actor] };
    if (route === '/api/user/options' || route === '/api/task/assignees') return [actor];
    return [];
  };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      // Session telemetry and preferences also stay inside this fixture server.
      res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(api(decodeURIComponent(url.pathname).replace(/\/$/, ''), url.searchParams))); return;
    }
    let file = path.resolve(root, decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html');
    if (!file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) file = path.join(root, 'index.html');
    res.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' })[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, pipe: true });
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const origin = 'http://127.0.0.1:' + server.address().port;
    await page.setRequestInterception(true);
    page.on('request', request => new URL(request.url()).origin === origin ? request.continue().catch(() => {}) : request.abort().catch(() => {}));
    await page.setViewport({ width: 1440, height: 1000 });
    await page.goto(origin + '/auth', { waitUntil: 'networkidle0' });
    const token = Buffer.from('{}').toString('base64url') + '.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url') + '.fixture';
    await page.evaluate((actor, token) => { localStorage.setItem('user', JSON.stringify(actor)); localStorage.setItem('token', token); localStorage.setItem('crm-language', 'en'); }, actor, token);
    await page.goto(origin + '/lead', { waitUntil: 'networkidle0' });
    await page.waitForSelector('.crm-record-row [data-label="Full Name"]');
    assert.equal(await page.$eval('.crm-record-row [data-label="Full Name"]', node => node.textContent.trim()), fullName);
    await page.type('.crm-table-search input', 'NoSuchPerson');
    await page.waitForFunction(() => document.querySelectorAll('.crm-record-row').length === 0);
    await page.focus('.crm-table-search input');
    await page.keyboard.down('Control'); await page.keyboard.press('A'); await page.keyboard.up('Control');
    await page.type('.crm-table-search input', lead.leadLastName);
    await page.waitForFunction(() => document.querySelectorAll('.crm-record-row').length === 1);
    await page.screenshot({ path: path.join(artifacts, 'lead-full-name.png') });
    console.log('PASS: lead primary column displays Full Name and surname search finds it');
    await page.evaluate(() => localStorage.setItem('crm-language', 'fa'));
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForFunction(name => [...document.querySelectorAll('.crm-record-row [data-label]')].some(node => node.dataset.label === '\u0646\u0627\u0645 \u06a9\u0627\u0645\u0644' && node.textContent.trim() === name), {}, fullName);
    await page.screenshot({ path: path.join(artifacts, 'lead-full-name-persian.png') });
    await page.evaluate(() => localStorage.setItem('crm-language', 'en'));
    await page.goto(origin + '/contacts', { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => document.querySelectorAll('.crm-record-row').length === 2);
    const contactNames = await page.$$eval('.crm-record-row [data-label="Full Name"]', nodes => nodes.map(node => node.textContent.trim()));
    assert(contactNames.includes('Sara Demir'), JSON.stringify(contactNames));
    assert(contactNames.includes(fullName), JSON.stringify(contactNames));
    await page.screenshot({ path: path.join(artifacts, 'contact-full-names.png') });
    console.log('PASS: contacts show joined inputs and a historical transfer full name');
    await page.goto(origin + '/opportunities', { waitUntil: 'networkidle0' });
    await page.waitForSelector('.crm-opportunity-card__title');
    const titles = await page.$$eval('.crm-opportunity-card__title', nodes => nodes.map(node => node.textContent.trim()));
    assert(titles.includes(fullName), JSON.stringify(titles));
    assert(titles.includes('Custom Villa Sale'), JSON.stringify(titles));
    await page.screenshot({ path: path.join(artifacts, 'opportunity-full-names.png') });
    assert.deepEqual(errors, []);
    console.log('PASS: transferred opportunity names are complete and custom titles are preserved; no browser errors');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
