// Isolated browser fixtures; never mutates the online CRM.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const puppeteer = require('../server/node_modules/puppeteer');
async function main() {
  const root = path.resolve(process.argv[2] || 'layout-artifacts/property-status-build');
  const artifacts = path.resolve('layout-artifacts/property-status-browser');
  fs.mkdirSync(artifacts, { recursive: true });
  const actor = { _id: '100000000000000000000001', role: 'admin', firstName: 'Fixture' };
  const statuses = ['AVAILABLE', 'SOLD', 'RENTED', 'RESERVED', 'CUSTOM_WAITING'];
  const label = (en, fa) => ({ en, fa, tr: en });
  const field = (name, type, text, extra = {}) => ({ name, type, kind: 'SYSTEM_FIELD', enabled: true, label: text, ...extra });
  const definition = { moduleName: 'Properties', fields: [
    field('title', 'text', label('Title', 'عنوان')),
    field('transactionType', 'radio', label('Transaction Type', 'نوع معامله'), { options: ['SALE', 'RENT'].map(value => ({ value, label: label(value, value) })) }),
    field('sale.status', 'select', label('Transaction Status', 'وضعیت معامله'), { defaultValue: 'AVAILABLE', options: statuses.map(value => ({ value, label: label(value, value) })) }),
    field('propertyAgent', 'select', label('Assigned Property Agent', 'کارشناس مسئول ملک'), { relation: 'Users' }),
    field('residence', 'select', label('Residence', 'رزیدانس'), { relation: 'Residences' }),
    field('district', 'text', label('District', 'منطقه'), { catalog: 'districts' }),
    field('neighborhood', 'text', label('Neighborhood', 'محله')),
  ] };
  let record = { _id: '200000000000000000000001', title: 'Fixture property', transactionType: 'SALE', sale: { status: 'RESERVED' }, createBy: actor._id };
  let saves = 0;
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost'), route = decodeURIComponent(url.pathname).replace(/\/$/, '');
      if (route.startsWith('/api/')) {
        let data = [];
        if (route === '/api/estate/definitions/Properties') data = definition;
        else if (route === '/api/estate/Properties') data = { items: [record], total: 1 };
        else if (route === '/api/estate/Properties/' + record._id && req.method === 'PUT') {
          let raw = ''; for await (const chunk of req) raw += chunk;
          const body = JSON.parse(raw); assert(statuses.includes(body.sale.status));
          record = { ...record, ...body }; saves++; data = record;
        } else if (route.includes('/options')) data = [];
        else if (route.startsWith('/api/notification')) data = { notifications: [], unreadCount: 0, hasMore: false };
        else if (route === '/api/visibility/me') data = { visibility: {}, accessibleModules: [] };
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); return;
      }
      let file = path.resolve(root, decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html');
      if (!file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) file = path.join(root, 'index.html');
      res.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' })[path.extname(file)] || 'application/octet-stream');
      fs.createReadStream(file).pipe(res);
    } catch (error) { res.writeHead(500); res.end(JSON.stringify({ error: error.message })); }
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
    await page.goto(origin + '/auth', { waitUntil: 'networkidle0' });
    const token = 'e30.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url') + '.fixture';
    await page.evaluate((actor, token) => { localStorage.setItem('user', JSON.stringify(actor)); localStorage.setItem('token', token); }, actor, token);
    for (const [language, width] of [['en', 1440], ['fa', 390]]) {
      await page.setViewport({ width, height: 960 });
      await page.evaluate(language => localStorage.setItem('crm-language', language), language);
      await page.goto(origin + '/properties', { waitUntil: 'networkidle0' });
      await page.waitForSelector('.crm-record-row');
      await page.click('.crm-table-toolbar__main button');
      await page.waitForSelector('#filter-propertyAgent');
      assert.equal(await page.$$eval('.crm-entity-filters label', nodes => nodes.length), 0);
      for (const name of ['propertyAgent', 'residence', 'district']) {
        const expected = definition.fields.find(field => field.name === name).label[language];
        assert.deepEqual(await page.$eval('#filter-' + name, node => [node.placeholder, node.getAttribute('aria-label')]), [expected, expected]);
      }
      assert.deepEqual(await page.$$eval('.crm-entity-filters select[aria-label="' + definition.fields[2].label[language] + '"] option', nodes => nodes.map(node => node.value).filter(Boolean)), statuses);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await page.screenshot({ path: path.join(artifacts, 'filters-' + language + '.png'), fullPage: true });
      for (const transactionType of ['SALE', 'RENT']) {
        await page.click('.crm-row-actions button[aria-label="' + (language === 'fa' ? 'ویرایش' : 'Edit') + '"]');
        await page.waitForSelector('.crm-record-form [name="sale.status"]', { visible: true });
        await page.$eval('input[type="radio"][value="' + transactionType + '"]', node => node.click());
        assert.deepEqual(await page.$$eval('.crm-record-form [name="sale.status"] option', nodes => nodes.map(node => node.value).filter(Boolean)), statuses);
        await page.select('.crm-record-form [name="sale.status"]', 'CUSTOM_WAITING');
        const saved = page.waitForResponse(response => response.url().endsWith('/api/estate/Properties/' + record._id) && response.request().method() === 'PUT');
        await page.click('.crm-record-form .chakra-modal__footer button');
        assert.equal((await saved).status(), 200);
        await page.waitForSelector('.crm-record-form', { hidden: true });
        assert.equal(record.sale.status, 'CUSTOM_WAITING');
      }
      console.log('PASS: ' + language + ' / ' + width + 'px placeholders, accessible filters, all configured statuses and sale/rental edits');
    }
    assert.equal(saves, 4); assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(artifacts, 'verification.json'), JSON.stringify({ passed: true, saves, statuses, scenarios: 2, runtimeErrors: errors }, null, 2));
  } finally { if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
