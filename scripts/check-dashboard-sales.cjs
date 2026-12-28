// Compare the running API with this release using the same account and database.
// Print only verification metadata; never tokens, identities or transaction amounts.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const mongoose = require('../server/node_modules/mongoose');
require('../server/node_modules/dotenv').config({ path: path.resolve(__dirname, '../server/.env') });
const normalize = data => Object.fromEntries(Object.entries(data).map(([key, bucket]) => [key, {
  count: bucket.count,
  values: [...bucket.values].sort((a, b) => a.currency.localeCompare(b.currency)),
}]));

async function main() {
  let sessionId;
  try {
    await mongoose.connect(process.env.DB_URL || 'mongodb://127.0.0.1:27017', {
      dbName: process.env.DB || 'Prolink', autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 5000,
    });
    const actor = await require('../server/model/schema/user').findOne({ role: { $in: ['developer', 'admin'] }, deleted: false })
      .select('_id role +authVersion').lean();
    assert(actor, 'An active administrator is required for verification');
    const expected = await require('../server/services/dashboardFinance').dashboardFinance({ actor, query: {} });
    sessionId = crypto.randomBytes(32).toString('hex');
    await mongoose.connection.collection('Session').insertOne({ _id: sessionId, userId: actor._id, rememberMe: false,
      createdAt: new Date(), expiresAt: new Date(Date.now() + 300000), revokedAt: null, userAgent: 'Dashboard sales release verification' });
    const token = require('../server/node_modules/jsonwebtoken').sign({ userId: actor._id, sv: actor.authVersion || 0, sid: sessionId },
      require('../server/config/auth').jwtSecret, { expiresIn: '5m' });
    for (const origin of ['http://127.0.0.1:5001', 'http://127.0.0.1']) {
      const response = await fetch(origin + '/api/estate/dashboard/finance', { headers: { Authorization: token }, signal: AbortSignal.timeout(15000) });
      assert.equal(response.status, 200, 'Dashboard API unavailable: ' + origin);
      const actual = await response.json();
      if (JSON.stringify(normalize(actual)) !== JSON.stringify(normalize(expected))) {
        throw new Error('Running dashboard differs from this release. Restart NodeCRMBackend as a Windows administrator.');
      }
      console.log(JSON.stringify({ origin, verified: true, soldTransactions: actual.soldProperties.count,
        currencies: actual.soldProperties.values.map(value => value.currency) }));
    }
  } finally {
    if (sessionId) await mongoose.connection.collection('Session').deleteOne({ _id: sessionId }).catch(() => {});
    await mongoose.disconnect();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
