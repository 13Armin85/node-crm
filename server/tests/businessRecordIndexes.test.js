const { test } = require('node:test');
const assert = require('node:assert/strict');
const { allowRepeatedNames } = require('../services/businessRecordIndexes');

test('name migration preserves phone/email, file-content and internal uniqueness', async () => {
  const dropped = [], inspected = [];
  const db = { collection(name) { inspected.push(name); return {
    indexes: async () => [{ name: '_id_', key: { _id: 1 }, unique: true },
      { name: 'old_business', key: { _duplicateKeys: 1 }, unique: true },
      { name: 'workflow', key: { sourceContact: 1 }, unique: true },
      { name: 'normal_name', key: { name: 1 } }],
    dropIndex: async index => dropped.push({ collection: name, index }),
  }; } };
  await allowRepeatedNames(db);
  assert.equal(dropped.length, 2);
  assert(dropped.every(item => item.index === 'old_business'));
  assert(!inspected.includes('User')); assert(!inspected.includes('AuthSessions'));
  assert(!inspected.includes('formdefinitions')); assert(!inspected.includes('Tasks'));
  assert(!inspected.includes('Contacts')); assert(!inspected.includes('Leads')); assert(!inspected.includes('PartnerCustomers')); assert(!inspected.includes('estatefiles'));
});
test('migration tolerates missing business collections and propagates database failures', async () => {
  assert.deepEqual(await allowRepeatedNames({ collection() { return { indexes: async () => { throw Object.assign(new Error(), { code: 26 }); } }; } }), []);
  await assert.rejects(allowRepeatedNames({ collection() { return { indexes: async () => { throw new Error('connection failed'); } }; } }), /connection failed/);
});
