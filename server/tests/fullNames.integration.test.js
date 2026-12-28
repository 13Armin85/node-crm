const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const express = require('express');
const jwt = require('jsonwebtoken');
const { jwtSecret } = require('../config/auth');

test('complete names survive relationships, historical transfers and every lead conversion mode',
  { skip: process.env.CRM_FIXES_INTEGRATION !== '1', timeout: 60000 }, async t => {
  const dbName = 'crm_full_names_test_' + crypto.randomUUID().replace(/-/g, '');
  await mongoose.connect('mongodb://127.0.0.1:27017', { dbName, serverSelectionTimeoutMS: 5000 });
  mongoose.set('strictQuery', false);
  let server;
  t.after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    assert.equal(mongoose.connection.name, dbName); assert(dbName.startsWith('crm_full_names_test_'));
    await mongoose.connection.dropDatabase(); await mongoose.disconnect();
  });
  const app = express(); app.use(express.json()); app.use('/api', require('../controllers/route'));
  app.use(require('../middelwares/securityHeaders').errorHandler);
  const User = require('../model/schema/user');
  const { Lead, initializeLeadSchema } = require('../model/schema/lead');
  const { Contact, initializeContactSchema } = require('../model/schema/contact');
  const Opportunity = require('../model/schema/opprtunity');
  const Task = require('../model/schema/task');
  const CustomField = require('../model/schema/customField');
  const metadata = await CustomField.create({ moduleName: 'Leads', fields: require('../db/leadFields').leadFields });
  await CustomField.create({ moduleName: 'Contacts', fields: require('../db/contactFields').contactFields });
  await initializeLeadSchema(); await initializeContactSchema();
  const actor = await User.create({ username: 'names@example.test', password: 'unused', role: 'admin', firstName: 'Admin', lastName: 'Person' });
  server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  const api = async (method, route, body) => {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api' + route, { method,
      headers: { 'Content-Type': 'application/json', Authorization: jwt.sign({ userId: actor._id }, jwtSecret, { expiresIn: '5m' }) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, data: await response.json() };
  };
  const names = require('../services/personNames');
  await t.test('aggregation labels join names, recover matching historical sources, keep companies and avoid duplicate surnames', async () => {
    const fixtures = [
      { firstName: 'Ali', lastName: 'Karimi', fullName: 'Ali', expected: 'Ali Karimi' },
      { firstName: 'Ali Karimi', lastName: 'Karimi', expected: 'Ali Karimi' },
      { fullName: 'Ali', convertedLeads: [{ values: { leadName: 'Ali', leadLastName: 'Karimi' } }], expected: 'Ali Karimi' },
      { fullName: 'Own Name', convertedLeads: [{ values: { leadName: 'Ali', leadLastName: 'Karimi' } }], expected: 'Own Name' },
      { customerType: 'COMPANY', companyName: 'Example Company', firstName: 'Ali', lastName: 'Karimi', expected: 'Example Company' },
      { firstName: 'Only', expected: 'Only' },
    ];
    await mongoose.connection.collection('NameFixtures').insertMany(fixtures);
    const result = await mongoose.connection.collection('NameFixtures').aggregate([{ $project: { expected: 1, name: names.mongoPersonName('$$ROOT') } }]).toArray();
    for (const row of result) assert.equal(row.name, row.expected);
  });
  await t.test('names remain complete in options, tasks, activities, opportunities, invoices and property customers', async () => {
    const lead = await Lead.create({ leadName: 'Ali', leadLastName: 'Karimi', createBy: actor._id });
    const contact = await Contact.create({ firstName: 'Sara', lastName: 'Demir', fullName: 'Sara', createBy: actor._id });
    const opportunity = await Opportunity.create({ opportunityName: 'Villa Sale', lead: lead._id, contact: contact._id, createBy: actor._id });
    const task = await Task.create({ title: 'Follow up', category: 'Lead', assignToLead: lead._id, assignedToUser: actor._id, createBy: actor._id });
    const options = await api('GET', '/estate/Leads/options?id=' + lead._id);
    assert.equal(options.data[0].label, 'Ali Karimi');
    const deals = await api('GET', '/opportunity');
    assert.equal(deals.status, 200, JSON.stringify(deals));
    const row = deals.data.find(item => item._id === String(opportunity._id));
    assert.equal(row.leadName, 'Ali Karimi'); assert.equal(row.contactName, 'Sara Demir'); assert.equal(row.opportunityName, 'Villa Sale');
    const tasks = await api('GET', '/task'); assert.equal(tasks.status, 200, JSON.stringify(tasks));
    assert.equal(tasks.data.find(item => item._id === String(task._id)).assignToName, 'Ali Karimi');
    for (const [collection, route, fields, name] of [
      ['Emails', '/email', { createByLead: lead._id, sender: actor._id }, 'Ali Karimi'],
      ['PhoneCalls', '/phoneCall', { createByContact: contact._id, sender: actor._id }, 'Sara Demir'],
      ['Invoices', '/invoices', { contact: contact._id }, 'Sara Demir'],
    ]) {
      const model = { Emails: require('../model/schema/email'), PhoneCalls: require('../model/schema/phoneCall'), Invoices: require('../model/schema/invoices') }[collection];
      const id = new mongoose.Types.ObjectId();
      await model.collection.insertOne({ _id: id, ...fields, createBy: actor._id, deleted: false });
      const listing = await api('GET', route); assert.equal(listing.status, 200, JSON.stringify(listing));
      const item = listing.data.find(item => item._id === String(id)); assert(item, route);
      assert.equal(item.contactName || item.createByName, name, route);
    }
    const Partner = require('../model/schema/partnerCustomer');
    const partnerId = new mongoose.Types.ObjectId();
    await Partner.collection.insertOne({ _id: partnerId, customerType: 'INDIVIDUAL', fullName: 'Mina', firstName: 'Mina', lastName: 'Rezaei', createBy: actor._id, deleted: false });
    assert.equal((await api('GET', '/estate/Partner%20Customers/options?id=' + partnerId)).data[0].label, 'Mina Rezaei');
    const company = await Partner.create({ customerType: 'COMPANY', companyName: 'Estate Company', fullName: 'Representative', createBy: actor._id });
    assert.equal((await api('GET', '/estate/Partner%20Customers/options?id=' + company._id)).data[0].label, 'Estate Company');
    const linkedFiles = await require('../services/documentRelations').hydrateDocumentRelations({ actor }, [{
      relatedRecords: [{ entityType: 'Lead', entityId: lead._id, label: 'Ali' },
        { entityType: 'Contact', entityId: contact._id, label: 'Sara' }],
    }]);
    assert.deepEqual(linkedFiles[0].relatedRecords.slice(0, 2).map(record => record.label), ['Ali Karimi', 'Sara Demir']);
    assert(linkedFiles[0].relatedRecords.some(record => record.entityType === 'Opportunity' && String(record.entityId) === String(opportunity._id)));
    const { Property } = require('../model/schema/property');
    const property = await Property.create({ title: 'Property', createBy: actor._id, sale: { status: 'SOLD', buyerType: 'PARTNER_CUSTOMER', partnerCustomer: partnerId } });
    const listing = await api('GET', '/estate/Properties');
    assert.equal(listing.data.items.find(item => item._id === String(property._id)).sale.customerName, 'Mina Rezaei');
  });
  await t.test('all conversion modes keep separate inputs and produce full destination labels and original history', async () => {
    for (const mode of ['contact', 'opportunity', 'contactAndOpportunity']) {
      const created = await api('POST', '/form/add', { moduleId: String(metadata._id), leadName: 'علی', leadLastName: 'کریمی', leadEmail: mode + '@example.test' });
      assert.equal(created.status, 200, JSON.stringify(created));
      const leadId = created.data.data._id;
      const converted = await api('POST', '/lead/convert/' + leadId, { mode });
      assert.equal(converted.status, 200, JSON.stringify(converted));
      const source = await Lead.findById(leadId).lean();
      assert.equal(source.leadName, 'علی'); assert.equal(source.leadLastName, 'کریمی');
      if (converted.data.contactId) {
        const contact = await Contact.findById(converted.data.contactId).lean();
        assert.equal(contact.firstName, 'علی'); assert.equal(contact.lastName, 'کریمی'); assert.equal(contact.fullName, 'علی کریمی');
        assert.equal((await api('GET', '/estate/Contacts/options?id=' + contact._id)).data[0].label, 'علی کریمی');
        const next = await api('POST', '/contact/to-opportunity/' + contact._id);
        assert.equal(next.status, 200, JSON.stringify(next));
        assert.equal((await Opportunity.findById(next.data.opportunityId).lean()).opportunityName, 'علی کریمی');
      }
      if (converted.data.opportunityId) {
        const opportunity = await Opportunity.findById(converted.data.opportunityId).lean();
        assert.equal(opportunity.opportunityName, 'علی کریمی');
        assert.equal(opportunity.convertedLeads[0].values.leadLastName, 'کریمی');
      }
    }
  });
  await t.test('existing truncated conversion names display fully without rewriting stored source snapshots or custom titles', async () => {
    const snapshot = { leadId: String(new mongoose.Types.ObjectId()), values: { leadName: 'Ali', leadLastName: 'Karimi' } };
    const contactId = new mongoose.Types.ObjectId();
    await Contact.collection.insertOne({ _id: contactId, fullName: 'Ali', convertedLeads: [snapshot], createBy: actor._id, deleted: false });
    const contact = (await api('GET', '/contact')).data.find(item => item._id === String(contactId));
    assert.equal(contact.fullName, 'Ali Karimi');
    assert.equal((await api('GET', '/estate/Contacts/options?id=' + contactId)).data[0].label, 'Ali Karimi');
    assert.equal((await Contact.collection.findOne({ _id: contactId })).fullName, 'Ali');
    const opportunity = await Opportunity.create({ opportunityName: 'Ali', convertedLeads: [snapshot], createBy: actor._id });
    const record = (await api('GET', '/opportunity/view/' + opportunity._id)).data;
    assert.equal(record.opportunityName, 'Ali Karimi');
    assert.equal((await Opportunity.collection.findOne({ _id: opportunity._id })).opportunityName, 'Ali');
  });
});
