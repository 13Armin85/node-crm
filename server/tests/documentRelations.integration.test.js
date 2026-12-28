const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const mongoose = require('mongoose');
const express = require('express');
const jwt = require('jsonwebtoken');
const { jwtSecret } = require('../config/auth');

test('document uploads preserve verified property/owner and customer/property links', { skip: process.env.DOCUMENTS_INTEGRATION !== '1' }, async t => {
  const dbName = 'crm_document_relations_test_' + crypto.randomUUID().replace(/-/g, '');
  await mongoose.connect('mongodb://127.0.0.1:27017', { dbName, serverSelectionTimeoutMS: 5000 });
  mongoose.set('strictQuery', false);
  const app = express(); app.use(express.json()); app.use('/api', require('../controllers/route'));
  const User = require('../model/schema/user'), Document = require('../model/schema/document');
  const { Contact } = require('../model/schema/contact'), { Lead } = require('../model/schema/lead');
  const { Property } = require('../model/schema/property');
  const admin = await User.create({ username: 'admin@example.test', password: 'unused', role: 'admin' });
  const restricted = await User.create({ username: 'restricted@example.test', password: 'unused', role: 'user', moduleVisibility: { Properties: false } });
  const owner = await Contact.create({ fullName: 'Property Owner', createBy: admin._id });
  const property = await Property.create({ title: 'Garden Villa', propertyOwner: owner._id, createBy: admin._id });
  const unrelated = await Property.create({ title: 'Unrelated', createBy: admin._id });
  const lead = await Lead.create({ associatedListing: property._id, createBy: admin._id });
  await Contact.updateOne({ _id: owner._id }, { $addToSet: { interestProperty: property._id } });
  const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  const uploadedPaths = [];
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    const root = path.resolve(__dirname, '../uploads/document');
    for (const filePath of uploadedPaths) { assert(filePath.startsWith(root + path.sep)); await fs.unlink(filePath).catch(() => {}); }
    assert.equal(mongoose.connection.name, dbName); assert(dbName.startsWith('crm_document_relations_test_'));
    await mongoose.connection.dropDatabase(); await mongoose.disconnect();
  });
  const token = actor => jwt.sign({ userId: actor._id }, jwtSecret, { expiresIn: '5m' });
  const get = async (route, actor = admin) => {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + route, { headers: { Authorization: token(actor) } });
    return { status: response.status, data: await response.json() };
  };
  const upload = async (type, id, extra = {}, actor = admin) => {
    const form = new FormData(); form.append('entityType', type); form.append('entityId', String(id));
    for (const [key, value] of Object.entries(extra)) form.append(key, String(value));
    form.append('files', new Blob(['document relation ' + crypto.randomUUID()], { type: 'text/plain' }), 'relation.txt');
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/document/add', {
      method: 'POST', headers: { Authorization: token(actor) }, body: form,
    });
    const data = await response.json();
    if (data.folder) {
      const folder = await Document.findById(data.folder._id).lean();
      uploadedPaths.push(...folder.file.map(file => file.path));
    }
    return { status: response.status, data };
  };
  await t.test('offers only the selected property owner and associated customer properties', async () => {
    const options = await get(`document/related-options?entityType=Property&entityId=${property._id}`);
    assert.equal(options.status, 200);
    assert.deepEqual(options.data.contacts, [{ value: String(owner._id), label: 'Property Owner' }]);
    for (const [type, record] of [['Lead', lead], ['Contact', owner]]) {
      const result = await get(`document/related-options?entityType=${type}&entityId=${record._id}`);
      assert.equal(result.status, 200);
      assert.deepEqual(result.data.properties, [{ value: String(property._id), label: 'Garden Villa' }]);
    }
  });
  await t.test('stores property and owner names together and supports both relation filters', async () => {
    const result = await upload('Property', property._id, { linkContact: owner._id });
    assert.equal(result.status, 200, JSON.stringify(result.data));
    const file = result.data.folder.file.at(-1);
    assert.equal(file.linkProperty, String(property._id)); assert.equal(file.linkContact, String(owner._id));
    assert.deepEqual(file.relatedRecords.map(item => item.label), ['Garden Villa', 'Property Owner']);
    const listing = await get(`document?entityType=Contact&entityId=${owner._id}`);
    assert.equal(listing.data.flatMap(folder => folder.files).length, 1);
  });
  await t.test('stores a property alongside either a lead or a contact', async () => {
    for (const [type, record] of [['Lead', lead], ['Contact', owner]]) {
      const result = await upload(type, record._id, { linkProperty: property._id });
      assert.equal(result.status, 200, JSON.stringify(result.data));
      const file = result.data.folder.file.at(-1);
      assert.equal(file.entityType, type); assert.equal(file.linkProperty, String(property._id));
      assert.equal(file.relatedRecords[1].label, 'Garden Villa');
    }
  });
  await t.test('legacy documents show their stored category, owner and property names without uploading again', async () => {
    const folder = await Document.create({ folderName: 'Legacy Documents', createBy: admin._id, file: [{
      fileName: 'legacy-plan.pdf', path: '/test/legacy-plan.pdf', category: 'PROPERTIES',
      linkProperty: property._id, linkContact: owner._id, customFields: { reference: 'Original reference', pages: 0 },
    }] });
    const result = await get('document');
    assert.equal(result.status, 200);
    const file = result.data.find(item => item._id === String(folder._id)).files[0];
    assert.equal(file.entityType, 'Property');
    assert.deepEqual(file.relatedRecords.slice(0, 2).map(record => record.label), ['Garden Villa', 'Property Owner']);
    assert(file.relatedRecords.some(record => record.entityType === 'Lead' && record.entityId === String(lead._id)));
    assert.equal(file.customFields.reference, 'Original reference'); assert.equal(file.customFields.pages, 0);
  });
  await t.test('legacy record upload placeholders do not prevent the real customer link', async () => {
    const result = await upload('Contact', owner._id, { linkLead: 'false' });
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.equal(result.data.folder.file.at(-1).linkContact, String(owner._id));
  });
  await t.test('lead detail uploads without a folder preserve the lead link, appear in both lists and download for the assigned user', async () => {
    const assigned = await Lead.create({ createBy: admin._id, assignUser: restricted._id });
    const result = await upload('Lead', assigned._id, { linkLead: assigned._id, folderName: '', filename: '', customFields: '{}' }, restricted);
    assert.equal(result.status, 200, JSON.stringify(result.data));
    const file = result.data.folder.file.at(-1);
    assert.equal(result.data.folder.isRoot, true);
    assert.equal(result.data.folder.createBy, String(restricted._id));
    assert.equal(file.category, 'LEADS'); assert.equal(file.entityType, 'Lead');
    assert.equal(file.entityId, String(assigned._id)); assert.equal(file.linkLead, String(assigned._id));
    for (const route of [`document?entityType=Lead&entityId=${assigned._id}`, 'document?category=LEADS']) {
      const listing = await get(route, restricted);
      assert.equal(listing.status, 200);
      assert(listing.data.flatMap(folder => folder.files).some(item => item._id === file._id
        && item.relatedRecords.some(record => record.entityType === 'Lead' && record.entityId === String(assigned._id))));
    }
    const downloaded = await fetch('http://127.0.0.1:' + server.address().port + '/api/document/download/' + file._id, {
      headers: { Authorization: token(restricted) },
    });
    assert.equal(downloaded.status, 200); assert.match(downloaded.headers.get('content-disposition'), /attachment/);
    assert.match(await downloaded.text(), /^document relation /);
  });
  await t.test('rejects unrelated secondary records and inaccessible primary records', async () => {
    // Test validation directly so a rejected upload does not leave test bytes on disk.
    const { documentRelations } = require('../services/documentRelations');
    await assert.rejects(documentRelations({ actor: admin, body: { linkProperty: String(unrelated._id) } },
      { entityType: 'Lead', entityId: String(lead._id) }), error => error.code === 'relationNotFound');
    const result = await get(`document/related-options?entityType=Property&entityId=${property._id}`, restricted);
    assert.equal(result.status, 404);
  });
  await t.test('one existing file follows current opportunity, lead and contact relationships in both directions', async () => {
    const customer = await Contact.create({ fullName: 'Linked Customer', createBy: admin._id });
    const source = await Lead.create({ leadName: 'Linked Lead', contact: customer._id, assignUser: admin._id, createBy: admin._id });
    const first = await upload('Lead', source._id);
    assert.equal(first.status, 200, JSON.stringify(first));
    const firstId = first.data.folder.file.at(-1)._id;
    const opportunity = await require('../model/schema/opprtunity').create({ opportunityName: 'Linked opportunity', lead: source._id, contact: customer._id, properties: [property._id], createBy: admin._id });
    const second = await upload('Opportunity', opportunity._id);
    assert.equal(second.status, 200, JSON.stringify(second));
    const secondId = second.data.folder.file.at(-1)._id;
    const task = await require('../model/schema/task').create({ title: 'Linked task', opportunity: opportunity._id, createBy: admin._id });
    const third = await upload('Task', task._id);
    assert.equal(third.status, 200, JSON.stringify(third));
    const thirdId = third.data.folder.file.at(-1)._id;
    for (const [type, id] of [['Lead', source._id], ['Contact', customer._id], ['Opportunity', opportunity._id], ['Task', task._id], ['Property', property._id]]) {
      const listing = await get(`document?entityType=${type}&entityId=${id}`);
      assert.equal(listing.status, 200, JSON.stringify(listing));
      const ids = listing.data.flatMap(folder => folder.files).map(file => file._id);
      for (const fileId of [firstId, secondId, thirdId]) assert.equal(ids.filter(id => id === fileId).length, 1);
    }
    const global = (await get('document?category=CONTACTS')).data.flatMap(folder => folder.files);
    assert(global.some(file => file._id === secondId));
    await Lead.updateOne({ _id: source._id }, { $set: { deleted: true, conversion: { completedAt: new Date(), contactId: customer._id, opportunityId: opportunity._id } } });
    assert((await get(`document?entityType=Contact&entityId=${customer._id}`)).data.flatMap(folder => folder.files).some(file => file._id === firstId));
    const unrelated = (await get(`document?entityType=Lead&entityId=${lead._id}`)).data.flatMap(folder => folder.files);
    assert(!unrelated.some(file => [firstId, secondId].includes(file._id)));
    const viewer = await User.create({ username: 'document-viewer@example.test', password: 'unused', role: 'user', moduleVisibility: { Documents: true, Opportunities: true, Contacts: true, Properties: false } });
    const scoped = (await get(`document?entityType=Opportunity&entityId=${opportunity._id}`, viewer)).data.flatMap(folder => folder.files);
    const document = scoped.find(file => file._id === secondId);
    assert(document);
    assert(!document.relatedRecords.some(record => record.entityType === 'Lead' || record.entityType === 'Property'));
    const removed = await fetch('http://127.0.0.1:' + server.address().port + '/api/document/delete/' + secondId, { method: 'DELETE', headers: { Authorization: token(admin) } });
    assert.equal(removed.status, 200);
    assert(!(await get(`document?entityType=Contact&entityId=${customer._id}`)).data.flatMap(folder => folder.files).some(file => file._id === secondId));
  });
  await t.test('estate form attachments share storage and identity with the document center, including deletion', async () => {
    const form = new FormData();
    const bytes = 'estate attachment ' + crypto.randomUUID();
    form.append('files', new Blob([bytes], { type: 'text/plain' }), 'estate.txt');
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/estate/files', { method: 'POST', headers: { Authorization: token(admin) }, body: form });
    assert.equal(response.status, 201);
    const [stored] = await response.json();
    const File = mongoose.model('EstateFile'), metadata = await File.findById(stored.id).lean();
    const estatePath = path.resolve(__dirname, '../uploads/estate', metadata.storageName);
    t.after(async () => { assert(estatePath.startsWith(path.resolve(__dirname, '../uploads/estate') + path.sep)); await fs.unlink(estatePath).catch(() => {}); });
    const record = await Property.findById(property._id);
    record.files.push({ _id: stored.id, name: stored.name, storageName: metadata.storageName });
    await record.save();
    await require('../services/recordAttachments').syncRecordAttachments('Properties', record);
    const listing = (await get(`document?entityType=Property&entityId=${property._id}`)).data.flatMap(folder => folder.files);
    assert.equal(listing.filter(file => file._id === stored.id).length, 1);
    const Task = require('../model/schema/task');
    const task = await Task.create({ title: 'Task attachment', assignToLead: lead._id, createBy: admin._id });
    await Task.updateOne({ _id: task._id }, { $set: { customFields: { proof: [stored] } } });
    assert((await get(`document?entityType=Task&entityId=${task._id}`)).data.flatMap(folder => folder.files).some(file => file._id === stored.id));
    assert.equal((await get('document')).data.flatMap(folder => folder.files).filter(file => file._id === stored.id).length, 1);
    record.files = []; await record.save();
    assert((await get(`document?entityType=Task&entityId=${task._id}`)).data.flatMap(folder => folder.files).some(file => file._id === stored.id));
    const download = await fetch('http://127.0.0.1:' + server.address().port + '/api/document/download/' + stored.id, { headers: { Authorization: token(admin) } });
    assert.equal(download.status, 200); assert.equal(await download.text(), bytes);
    const removed = await fetch('http://127.0.0.1:' + server.address().port + '/api/document/delete/' + stored.id, { method: 'DELETE', headers: { Authorization: token(admin) } });
    assert.equal(removed.status, 200);
    assert.equal((await Property.findById(property._id).lean()).files.length, 0);
    assert.deepEqual((await Task.findById(task._id).lean()).customFields.proof, []);
    assert.equal((await get('estate/files/' + stored.id)).status, 404);
    assert(!(await get('document')).data.flatMap(folder => folder.files).some(file => file._id === stored.id));
  });
});
