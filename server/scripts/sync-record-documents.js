// Add central document references for existing record attachments; no bytes are copied.
require('dotenv').config({ path: require('node:path').resolve(__dirname, '../.env') });
const mongoose = require('mongoose');
async function main() {
  await mongoose.connect(process.env.DB_URL || 'mongodb://127.0.0.1:27017', { dbName: process.env.DB || 'Prolink', serverSelectionTimeoutMS: 10000 });
  require('../controllers/route');
  const { syncRecordAttachments } = require('../services/recordAttachments');
  let count = 0;
  for (const name of ['Properties', 'Residences', 'Contacts', 'Leads', 'Opportunities', 'PartnerCustomers', 'Tasks', 'Meetings', 'Calls', 'Emails', 'Invoices', 'Quotes']) {
    for await (const record of mongoose.model(name).find({ deleted: { $ne: true }, $or: [{ 'files.0': { $exists: true } }, { customFields: { $exists: true, $ne: {} } }] }).lean().cursor()) {
      await syncRecordAttachments(name, record); count++;
    }
  }
  console.log(`Synchronized attachments for ${count} records.`);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
