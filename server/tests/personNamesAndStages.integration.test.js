const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const express = require('express');
const jwt = require('jsonwebtoken');
const { jwtSecret } = require('../config/auth');

test('names, property agents and changing sales stages persist across CRM workflows',
  { skip: process.env.CRM_FIXES_INTEGRATION !== '1', timeout: 60000 }, async t => {
  const dbName = 'crm_names_stages_test_' + crypto.randomUUID().replace(/-/g, '');
  await mongoose.connect('mongodb://127.0.0.1:27017', { dbName, serverSelectionTimeoutMS: 5000 });
  mongoose.set('strictQuery', false);
  let server;
  t.after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    assert.equal(mongoose.connection.name, dbName); assert(dbName.startsWith('crm_names_stages_test_'));
    await mongoose.connection.dropDatabase(); await mongoose.disconnect();
  });
  const app = express(); app.use(express.json()); app.use('/api', require('../controllers/route'));
  app.use(require('../middelwares/securityHeaders').errorHandler);
  const User = require('../model/schema/user');
  const { Lead, initializeLeadSchema } = require('../model/schema/lead');
  const { Contact, initializeContactSchema } = require('../model/schema/contact');
  const FormDefinition = require('../model/schema/formDefinition');
  const CustomField = require('../model/schema/customField');
  const { defaults } = require('../services/formDefinitions');
  const leadModule = await CustomField.create({ moduleName: 'Leads', fields: require('../db/leadFields').leadFields });
  await CustomField.create({ moduleName: 'Contacts', fields: require('../db/contactFields').contactFields });
  await initializeLeadSchema(); await initializeContactSchema();
  const actor = await User.create({ username: 'names-admin', role: 'admin', password: 'unused' });
  const agent = await User.create({ username: 'names-agent', role: 'user', password: 'unused' });
  server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  const api = async (method, route, body) => {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api' + route, { method,
      headers: { 'Content-Type': 'application/json', Authorization: jwt.sign({ userId: actor._id }, jwtSecret, { expiresIn: '5m' }) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, data: await response.json() };
  };
  const stageOptions = values => values.map(value => ({ value, label: { en: value, fa: value, tr: value } }));
  const configureStages = async values => {
    const current = await api('GET', '/estate/definitions/Opportunities');
    const result = await api('PUT', '/estate/definitions/Opportunities', { ...current.data,
      fields: current.data.fields.map(field => field.name === 'salesStage' ? { ...field, defaultValue: values[0], options: stageOptions(values) } : field) });
    assert.equal(result.status, 200, JSON.stringify(result));
    return result.data;
  };

  await t.test('every current stage, future stages and historical values save through create, edit and stage endpoints', async () => {
    const initial = await api('GET', '/estate/definitions/Opportunities');
    const stages = initial.data.fields.find(field => field.name === 'salesStage').options.map(option => option.value);
    for (const salesStage of stages) {
      const created = await api('POST', '/opportunity/add', { opportunityName: 'Stage ' + salesStage, salesStage, opportunityAmount: 0, amount: 0, commission: 0 });
      assert.equal(created.status, 200, JSON.stringify(created));
      assert.equal(created.data.salesStage, salesStage);
    }
    const configured = await configureStages(['مرحله جدید', 'Custom review']);
    assert.equal(configured.fields.find(field => field.name === 'salesStage').allowUnlistedOptions, true);
    for (const salesStage of ['مرحله جدید', 'Custom review']) {
      const created = await api('POST', '/opportunity/add', { opportunityName: 'New stage', salesStage, opportunityAmount: 0, amount: 0, commission: 0 });
      assert.equal(created.status, 200, JSON.stringify(created));
      await configureStages(['Renamed stage']);
      const edited = await api('PUT', '/opportunity/edit/' + created.data._id, { description: 'Retain removed stage', salesStage });
      assert.equal(edited.status, 200, JSON.stringify(edited)); assert.equal(edited.data.salesStage, salesStage);
      assert.equal((await api('PUT', '/opportunity/stage/' + created.data._id, { salesStage: 'Renamed stage' })).status, 200);
      const workspace = await api('GET', '/record-workspace/Opportunities/' + created.data._id);
      assert.deepEqual(workspace.data.definition.fields.find(field => field.name === 'salesStage').options.map(option => option.value), ['Renamed stage']);
    }
  });

  await t.test('surname and identity remain searchable in each conversion destination and pickers', async () => {
    for (const mode of ['contact', 'opportunity', 'contactAndOpportunity']) {
      const created = await api('POST', '/form/add', { moduleId: String(leadModule._id), leadName: 'علی', leadLastName: 'کریمی', leadEmail: mode + '@example.test' });
      assert.equal(created.status, 200, JSON.stringify(created));
      const id = created.data.data._id;
      const source = await api('GET', '/estate/Leads?q=' + encodeURIComponent('علي كريمي'));
      assert(source.data.items.some(item => item._id === id));
      const converted = await api('POST', '/lead/convert/' + id, { mode });
      assert.equal(converted.status, 200, JSON.stringify(converted));
      if (converted.data.contactId) {
        const contact = await Contact.findById(converted.data.contactId).lean();
        assert.equal(contact.firstName, 'علی'); assert.equal(contact.lastName, 'کریمی'); assert.equal(contact.fullName, 'علی کریمی');
        for (const query of ['علي كريمي', 'کریمی', mode + '@example.test']) {
          const found = await api('GET', '/estate/Contacts/options?q=' + encodeURIComponent(query));
          assert(found.data.some(item => item.value === String(contact._id)), JSON.stringify(found));
        }
      }
      if (converted.data.opportunityId) {
        const opportunity = await require('../model/schema/opprtunity').findById(converted.data.opportunityId).lean();
        assert.equal(opportunity.opportunityName, 'علی کریمی'); assert.equal(opportunity.salesStage, 'Renamed stage');
        const found = await api('GET', '/estate/Opportunities/options?q=' + encodeURIComponent(mode + '@example.test'));
        assert(found.data.some(item => item.value === String(opportunity._id)));
      }
      assert.equal((await Lead.findById(id)).leadLastName, 'کریمی');
    }
  });

  await t.test('contact full names follow partial name edits, imports and legacy reads', async () => {
    const contact = await Contact.create({ firstName: 'Sara', lastName: 'Yilmaz', fullName: 'Stale', createBy: actor._id });
    assert.equal(contact.fullName, 'Sara Yilmaz');
    const edited = await api('PUT', '/contact/edit/' + contact._id, { lastName: 'Demir' });
    assert.equal(edited.status, 200, JSON.stringify(edited));
    assert.equal((await Contact.findById(contact._id).lean()).fullName, 'Sara Demir');
    const imported = await Contact.insertMany([{ firstName: 'Imported', lastName: 'Person', createBy: actor._id }]);
    assert.equal(imported[0].fullName, 'Imported Person');
    await Contact.collection.updateOne({ _id: contact._id }, { $set: { fullName: 'Stale' } });
    const listing = await api('GET', '/contact');
    assert.equal(listing.data.find(item => item._id === String(contact._id)).fullName, 'Sara Demir');
  });

  await t.test('assigned property agent filters count and rows and rejects malformed IDs', async () => {
    const { Property } = require('../model/schema/property');
    await Property.create({ title: 'Agent property', propertyAgent: agent._id, createBy: actor._id });
    await Property.create({ title: 'Admin property', propertyAgent: actor._id, createBy: actor._id });
    const result = await api('GET', '/estate/Properties?propertyAgent=' + agent._id);
    assert.equal(result.status, 200, JSON.stringify(result)); assert.equal(result.data.total, 1);
    assert.equal(result.data.items[0].title, 'Agent property');
    assert.equal((await api('GET', '/estate/Properties?propertyAgent=invalid')).status, 400);
  });
});
