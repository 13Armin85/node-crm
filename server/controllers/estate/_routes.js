const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const auth = require('../../middelwares/auth');
const { loadUser, permit, adminOnly, scope, can } = require('../../middelwares/permissions');
const { Property } = require('../../model/schema/property');
const PartnerCustomer = require('../../model/schema/partnerCustomer');
const Residence = require('../../model/schema/residence');
const { Lead } = require('../../model/schema/lead');
const { Contact } = require('../../model/schema/contact');
const FormDefinition = require('../../model/schema/formDefinition');
const { defaults, legacyModules, getDefinition } = require('../../services/formDefinitions');
const { validateFields, normalizeProperty, normalizeSale, validateDefinition, objectId, fail, InputError } = require('../../services/estateValidation');
const { withCustomerNames } = require('../../services/estateCustomerNames');
const { getTryUsdRate } = require('../../services/exchangeRate');
const { readScope, readActor } = require('../../services/recordAccess');
const { notifyRecordActivity } = require('../../services/notifications');
const router = express.Router();
const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const modules = {
  Properties: { model: Property, search: ['title', 'district', 'neighborhood', 'propertyType', 'propertyAddress'], sort: ['title', 'price.amount', 'createdDate'], filters: ['propertyAgent', 'category', 'subtype', 'transactionType', 'suitableFor', 'district', 'neighborhood', 'residence', 'bedroom', 'buildingAge', 'occupancyStatus', 'floor', 'area.type', 'sale.status'] },
  'Partner Customers': { model: PartnerCustomer, search: ['fullName', 'firstName', 'lastName', 'companyName', 'phone', 'email'], sort: ['fullName', 'companyName', 'createdDate'], filters: ['customerType', 'status', 'district'] },
  Residences: { model: Residence, search: ['name', 'developer', 'city', 'district', 'neighborhood', 'address'], sort: ['name', 'price.amount', 'createdDate'], filters: ['category', 'transactionType', 'city', 'district', 'neighborhood', 'constructionStatus', 'occupancyStatus', 'sale.status', 'price.currency', 'paymentMethod'] },
  Leads: { model: Lead, search: ['leadName', 'leadLastName', 'leadEmail', 'leadMobile', 'leadPhoneNumber'], sort: ['leadName', 'createdDate'], filters: [] },
};
const fileSchema = new mongoose.Schema({ contentHash: String, name: String, storageName: String, mimeType: String, size: Number, uploadedAt: Date, createBy: mongoose.Schema.Types.ObjectId, deleted: { type: Boolean, default: false } });
fileSchema.index({ createBy: 1, contentHash: 1 }, { unique: true, partialFilterExpression: { contentHash: { $type: 'string' } } });
const File = mongoose.model('EstateFile', fileSchema);
const uploadRoot = path.resolve(__dirname, '../../uploads/estate');
const { createUpload, validateUploads, withinRoot, fileResponseHeaders } = require('../../services/secureFiles');
const upload = createUpload({ directory: uploadRoot, kind: 'estate', maxFiles: 10 });
router.use(auth, loadUser);
router.use('/districts', require('./districts'));
router.get('/definitions', asyncRoute(async (req, res) => {
  const legacy = await require('../../model/schema/customField').find({ deleted: false }).select('moduleName').lean();
  res.json([...new Set([...Object.keys(defaults), ...legacyModules, ...legacy.map(m => m.moduleName)])].filter(name => !['Account', 'Accounts', 'Payments'].includes(name)));
}));
router.get('/definitions/:module', asyncRoute(async (req, res) => {
  const definition = await getDefinition(req.params.module);
  if (!definition) return res.status(404).json({ code: 'notFound' });
  res.json(definition);
}));
router.put('/definitions/:module', adminOnly, asyncRoute(async (req, res) => {
  const current = await getDefinition(req.params.module);
  if (!current) return res.status(404).json({ code: 'notFound' });
  const configured = defaults[req.params.module] || [];
  const configuredNames = new Set(configured.map(field => field.name));
  const baseline = {
    fields: [
      ...configured,
      ...current.fields.filter(field => field.kind === 'SYSTEM_FIELD' && !configuredNames.has(field.name)),
    ],
  };
  const fields = validateDefinition(req.body, current, baseline);
  const retained = new Set(fields.map(field => field.name));
  const removedFields = [...new Set([...(current.removedFields || []), ...baseline.fields.map(field => field.name)])].filter(name => !retained.has(name));
  if (req.body.revision !== current.revision) return res.status(409).json({ code: 'conflict' });
  let updated;
  if (!current._id) updated = await FormDefinition.create({ moduleName: req.params.module, fields, removedFields, revision: 1, updatedBy: req.actor._id });
  else updated = await FormDefinition.findOneAndUpdate({ _id: current._id, revision: current.revision }, { $set: { fields, removedFields, updatedBy: req.actor._id }, $inc: { revision: 1 } }, { new: true, runValidators: true });
  if (!updated) return res.status(409).json({ code: 'conflict' });
  res.json(await getDefinition(req.params.module));
}));
router.post('/files', (req, res, next) => {
  if (!['Properties', 'Partner Customers', 'Residences', ...legacyModules].some(m => can(req.actor, m, 'create') || can(req.actor, m, 'update'))) return res.status(403).json({ code: 'forbidden' });
  next();
}, upload.array('files', 10), validateUploads(uploadRoot), require('../../middelwares/duplicateUploads')('estate', uploadRoot), asyncRoute(async (req, res) => {
  const results = [];
  try {
    for (const file of req.files || []) {
      const stored = await File.create({ contentHash: file.contentHash, name: path.basename(file.originalname), storageName: file.filename, mimeType: file.mimetype, size: file.size, uploadedAt: new Date(), createBy: req.actor._id });
      results.push({ id: String(stored._id), name: stored.name, mimeType: stored.mimeType, size: stored.size, uploadedAt: stored.uploadedAt });
    }
    res.status(201).json(results);
  } catch (error) { await File.deleteMany({ _id: { $in: results.map(file => file.id) } }); await Promise.all((req.files || []).map(f => fs.promises.unlink(f.path).catch(() => {}))); throw error; }
}));
router.get('/files/:id', asyncRoute(async (req, res) => {
  if (!objectId(req.params.id)) fail('id');
  const file = await File.findOne({ _id: req.params.id, deleted: { $ne: true }, ...scope(req, 'Documents') });
  if (!file) return res.status(404).json({ code: 'notFound' });
  res.set('X-Content-Type-Options', 'nosniff');
  const safePath = withinRoot(uploadRoot, path.join(uploadRoot, file.storageName));
  if (!safePath) return res.status(404).json({ code: 'notFound' });
  fileResponseHeaders(res, safePath);
  res.download(safePath, path.basename(file.name));
}));
router.get('/dashboard/sales-summary', asyncRoute(async (req, res) => {
  if (!can(req.actor, 'Dashboard', 'view')) return res.status(403).json({ code: 'forbidden' });
  res.json(await require('../../services/liveDashboardReports').loadDashboardReport('salesSummary')(req));
}));
router.get('/dashboard/finance', asyncRoute(async (req, res) => {
  if (!can(req.actor, 'Dashboard', 'view')) return res.status(403).json({ code: 'forbidden' });
  res.json(await require('../../services/liveDashboardReports').loadDashboardReport('finance')(req));
}));
router.get('/dashboard/exchange-rate', asyncRoute(async (req, res) => {
  try {
    res.json(await getTryUsdRate());
  } catch (error) {
    res.status(503).json({ code: 'exchangeRateUnavailable', message: error.message });
  }
}));
router.param('module', (req, res, next, moduleName) => {
  req.estateModule = modules[moduleName]; next();
});
const moduleRequired = (req, res, next) => req.estateModule ? next() : res.status(404).json({ code: 'notFound' });
const permission = action => (req, res, next) => permit(req.params.module, action)(req, res, next);
const relationModules = {
  ...modules,
  Users: { model: require('../../model/schema/user'), search: ['firstName', 'lastName', 'username', 'phoneNumber'] },
  Contacts: { model: require('../../model/schema/contact').Contact, search: ['fullName', 'firstName', 'lastName', 'email', 'phoneNumber', 'mobileNumber', 'convertedLeads.values.leadName', 'convertedLeads.values.leadLastName', 'convertedLeads.values.leadEmail', 'convertedLeads.values.leadMobile', 'convertedLeads.values.leadPhoneNumber'] },
  Quotes: { model: require('../../model/schema/quotes'), search: ['title', 'quoteNumber'] },
  Opportunities: { model: require('../../model/schema/opprtunity'), search: ['name', 'opportunityName', 'title', 'convertedLeads.values.leadName', 'convertedLeads.values.leadLastName', 'convertedLeads.values.leadEmail', 'convertedLeads.values.leadMobile', 'convertedLeads.values.leadPhoneNumber', 'convertedContacts.values.fullName', 'convertedContacts.values.firstName', 'convertedContacts.values.lastName', 'convertedContacts.values.email', 'convertedContacts.values.phoneNumber', 'convertedContacts.values.mobileNumber'] },
  Documents: { model: require('../../model/schema/document'), search: ['folderName'] },
};
const { searchCondition, optionLabel } = require('../../services/relationSearch');
// Creating an owner creates an ordinary, reusable contact using the same
// configured contact fields as the Contacts section.
router.post('/Properties/owners', permit('Contacts', 'create'), asyncRoute(async (req, res) => {
  if (!can(req.actor, 'Properties', 'create') && !can(req.actor, 'Properties', 'update')) return res.status(403).json({ code: 'forbidden' });
  const definition = await getDefinition('Contacts');
  const values = validateFields(definition, req.body);
  for (const field of definition.fields.filter(field => field.type === 'file')) {
    const value = require('../../services/estateValidation').get(values, field.kind === 'CUSTOM_FIELD' ? `customFields.${field.name}` : field.name);
    for (const item of value || []) if (!await File.exists({ _id: item.id || item._id, ...scope(req, 'Contacts') })) fail(field.name, 'relationNotFound');
  }
  const record = await Contact.create({ ...values, createBy: req.actor._id, createdDate: new Date() });
  await notifyRecordActivity({ module: 'Contacts', record, actorId: req.actor._id, type: 'record_created' });
  res.status(201).json(record);
}));
router.get('/:module/options', permission('view'), asyncRoute(async (req, res) => {
  const requestedModule = ({ Account: 'Partner Customers', Accounts: 'Partner Customers' })[req.params.module] ||
    require('../../services/moduleVisibility').canonicalModule(req.params.module);
  const relation = Object.prototype.hasOwnProperty.call(relationModules, requestedModule) ? relationModules[requestedModule] : null;
  if (!relation) return res.status(404).json({ code: 'notFound' });
  if (requestedModule === 'Users') {
    if (req.query.id && !objectId(req.query.id)) fail('id');
    const filter = { ...searchCondition(['firstName', 'lastName', 'username'], req.query.q), ...(req.query.id ? { _id: req.query.id } : {}) };
    const users = await require('../../services/userDirectory').listUsers(filter);
    return res.json(users.map(item => ({ value: String(item._id), label: optionLabel(item) })));
  }
  const numericFields = relation.search.filter(field => relation.model.schema.path(field)?.instance === 'Number'
    || (requestedModule === 'Contacts' && field === 'phoneNumber'));
  const query = { $and: [{ deleted: false }, scope(req, requestedModule), searchCondition(relation.search, req.query.q, numericFields)] };
  if (req.query.id) { if (!objectId(req.query.id)) fail('id'); query._id = req.query.id; }
  const items = await relation.model.find(readScope(req, req.actor, requestedModule, query))
    .select([...relation.search, 'name', 'customerType'].join(' ')).sort({ _id: 1 }).limit(25).lean();
  res.json(items.map(item => ({ value: String(item._id), label: optionLabel(item) + (requestedModule === 'Contacts' && item.phoneNumber ? ` · ${item.phoneNumber}` : '') })));
}));
router.get('/:module', moduleRequired, permission('view'), asyncRoute(async (req, res) => {
  const { model, search, filters, sort } = req.estateModule;
  const query = { deleted: false, $and: [scope(req, req.params.module)] };
  const q = String(req.query.q || '').slice(0, 100);
  query.$and.push(...(searchCondition(search, q).$and || []));
  for (const key of filters) if (typeof req.query[key] === 'string' && req.query[key]) query[key] = req.query[key];
  if (query.propertyAgent && !objectId(query.propertyAgent)) fail('propertyAgent');
  if (req.params.module === 'Properties') {
    const definition = await getDefinition('Properties');
    for (const field of definition.fields.filter(require('../../services/propertySuitability').isSuitabilityField)) {
      const key = field.kind === 'CUSTOM_FIELD' ? 'customFields.' + field.name : field.name;
      if (typeof req.query[key] !== 'string' || !req.query[key]) continue;
      if (!field.options?.some(option => option.value === req.query[key])) fail(key);
      query[key] = req.query[key];
    }
  }
  if (req.params.module === 'Properties' && query.bedroom) {
    query.bedroom = require('../../services/roomPlans').normalizeBedroom(query.bedroom);
  }
  if (['Properties', 'Residences'].includes(req.params.module) && (req.query.priceMin || req.query.priceMax)) {
    query['price.amount'] = {};
    for (const [key, operator] of [['priceMin', '$gte'], ['priceMax', '$lte']]) if (req.query[key]) {
      const value = Number(req.query[key]); if (!Number.isFinite(value) || value < 0) fail(key); query['price.amount'][operator] = value;
    }
  }
  const page = Math.max(1, Math.min(100000, parseInt(req.query.page, 10) || 1));
  const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 20));
  const sortKey = sort.includes(req.query.sort) ? req.query.sort : 'createdDate';
  const records = model.find(readScope(req, req.actor, req.params.module, query))
    .sort({ [sortKey]: req.query.order === 'asc' ? 1 : -1, _id: 1 })
    .skip((page - 1) * limit)
    .limit(limit);
  if (req.params.module === 'Properties') {
    records.populate('createBy', 'firstName lastName username');
    records.populate({ path: 'propertyAgent', select: 'firstName lastName username', match: readScope(req, req.actor, 'Users', { deleted: false }) });
    records.populate({ path: 'propertyOwner', select: 'fullName firstName lastName phoneNumber', match: readScope(req, req.actor, 'Contacts', { deleted: false }) });
  }
  if (req.params.module === 'Leads') {
    records.populate('assignUser', 'firstName lastName username');
    records.populate({ path: 'associatedListing', select: 'title name', match: readScope(req, req.actor, 'Properties', { deleted: false }) });
  }
  const [items, total] = await Promise.all([records.lean(), model.countDocuments(readScope(req, req.actor, req.params.module, query))]);
  res.json({ items: ['Properties', 'Residences'].includes(req.params.module) ? await withCustomerNames(req, items) : items, total, page, limit });
}));
router.get('/:module/:id', moduleRequired, permission('view'), asyncRoute(async (req, res) => {
  if (!objectId(req.params.id)) fail('id');
  const recordQuery = req.estateModule.model.findOne({ _id: req.params.id, deleted: false, ...scope(req, req.params.module) });
  const record = await recordQuery.lean();
  if (!record) return res.status(404).json({ code: 'notFound' });
  res.json(['Properties', 'Residences'].includes(req.params.module) ? await withCustomerNames(req, record) : record);
}));
async function related(req, moduleName, id, field) {
  if (!objectId(id)) fail(field);
  if (!can(req.actor, moduleName, 'view')) throw Object.assign(new InputError('forbidden', field), { status: 403 });
  if (!await modules[moduleName].model.exists(readScope(req, req.actor, moduleName, { _id: id, deleted: false }))) fail(field, 'relationNotFound');
}
async function payload(req, previous = {}) {
  if (!['Properties', 'Partner Customers', 'Residences'].includes(req.params.module)) throw Object.assign(new Error('forbidden'), { status: 403, code: 'forbidden' });
  const definition = await getDefinition(req.params.module);
  // Merge nested objects for PATCH-like updates while validating the entire result.
  const body = { ...req.body };
  for (const key of ['price', 'area', 'sale', 'maintenanceFee', 'customFields']) if (req.body[key] !== undefined) body[key] = { ...previous[key], ...req.body[key] };
  let values = validateFields(definition, body, previous);
  if (req.params.module === 'Properties') {
    values.area ||= {};
    values.area.type ||= previous.area?.type || 'NET';
    // Retain historical values of fields removed from the editor. In particular,
    // hiding transaction fields must never reset an existing sale or tenancy.
    values = normalizeProperty({ ...previous, ...values,
      price: { ...previous.price, ...values.price }, area: { ...previous.area, ...values.area },
      sale: { ...previous.sale, ...values.sale },
    }, definition);
    values.name = values.title;
    values.status = values.sale.status === 'SOLD' ? 'Sold' : values.sale.status === 'RENTED' ? 'Rented' : values.sale.status === 'AVAILABLE' ? 'Available' : values.sale.status;
    if (values.residence) await related(req, 'Residences', values.residence, 'residence');
    for (const [field, moduleName] of [['propertyAgent', 'Users'], ['propertyOwner', 'Contacts']]) {
      if (values[field] === '') values[field] = null;
      if (!values[field]) continue;
      if (!objectId(values[field])) fail(field);
      const relation = relationModules[moduleName];
      const active = moduleName === 'Users' ? require('../../services/userDirectory').activeUsers() : { deleted: false };
      if (!await relation.model.exists(readScope(req, req.actor, moduleName, { _id: values[field], ...active }))) fail(field, 'relationNotFound');
    }
  }
  if (req.params.module === 'Residences') {
    values.transactionType ||= 'SALE';
    values.sale = normalizeSale(values.sale, values.transactionType);
    if (values.area) values.area.unit = 'M2';
  }
  if (['Properties', 'Residences'].includes(req.params.module)) {
    if (values.sale.lead) await related(req, 'Leads', values.sale.lead, 'sale.lead');
    if (values.sale.partnerCustomer) await related(req, 'Partner Customers', values.sale.partnerCustomer, 'sale.partnerCustomer');
  }
  if (['Properties', 'Residences'].includes(req.params.module)) {
    if (req.body.files && definition.fields.some(field => field.name === 'files' && field.enabled !== false)) {
      if (!Array.isArray(req.body.files) || req.body.files.length > 100) fail('files');
      const ids = req.body.files.map(item => String(item.id || item._id));
      if (new Set(ids).size !== ids.length) throw Object.assign(new InputError('duplicate', 'files'), { status: 409 });
      values.files = [];
      for (const item of req.body.files) {
        const id = item.id || item._id;
        if (!objectId(id)) fail('files');
        const file = await File.findOne({ _id: id, deleted: { $ne: true }, ...scope(req, req.params.module) }).lean();
        if (!file) fail('files', 'relationNotFound');
        values.files.push({ _id: file._id, name: file.name, mimeType: file.mimeType, size: file.size, uploadedAt: file.uploadedAt, storageName: file.storageName, url: `api/estate/files/${file._id}` });
      }
    }
  }
  if (req.params.module === 'Partner Customers' && values.customerType !== 'COMPANY') { values.companyName = ''; values.contactPerson = ''; values.taxNumber = ''; }
  for (const field of definition.fields.filter(f => f.type === 'file')) {
    const value = require('../../services/estateValidation').get(values, field.kind === 'CUSTOM_FIELD' ? `customFields.${field.name}` : field.name);
    for (const item of value || []) if (!await File.exists({ _id: item.id || item._id, deleted: { $ne: true }, ...scope(req, req.params.module) })) fail(field.name, 'relationNotFound');
  }
  return values;
}
router.post('/:module', moduleRequired, permission('create'), asyncRoute(async (req, res) => {
  const values = await payload(req);
  if (['Properties', 'Residences'].includes(req.params.module)) values.sale.soldBy = values.sale.status === 'SOLD' ? req.actor._id : null;
  const record = await req.estateModule.model.create({ ...values, createBy: req.actor._id, createdDate: new Date(), updatedDate: new Date() });
  await notifyRecordActivity({ module: req.params.module, record, actorId: req.actor._id, type: 'record_created' });
  res.status(201).json(record);
}));
router.put('/:module/:id', moduleRequired, permission('update'), asyncRoute(async (req, res) => {
  if (!objectId(req.params.id)) fail('id');
  const record = await req.estateModule.model.findOne({ _id: req.params.id, deleted: false, ...scope(req, req.params.module) });
  if (!record) return res.status(404).json({ code: 'notFound' });
  const previous = JSON.parse(JSON.stringify(record));
  const values = await payload(req, previous);
  if (['Properties', 'Residences'].includes(req.params.module)) {
    values.sale.soldBy = values.sale.status === 'SOLD'
      ? (previous.sale?.status === 'SOLD' && previous.sale?.soldBy ? previous.sale.soldBy : req.actor._id)
      : null;
  }
  record.set({ ...values, updatedDate: new Date() });
  await record.save();
  await notifyRecordActivity({ module: req.params.module, record, previous, actorId: req.actor._id });
  res.json(record);
}));
router.delete('/:module/:id', moduleRequired, permission('delete'), asyncRoute(async (req, res) => {
  if (!objectId(req.params.id)) fail('id');
  const key = req.params.module === 'Residences' ? 'residence' : req.params.module === 'Partner Customers' ? 'sale.partnerCustomer' : req.params.module === 'Leads' ? 'sale.lead' : null;
  if (key && (await Property.exists({ [key]: req.params.id, deleted: false }) || (key.startsWith('sale.') && await Residence.exists({ [key]: req.params.id, deleted: false })))) return res.status(409).json({ code: 'inUse' });
  const record = await req.estateModule.model.findOneAndUpdate({ _id: req.params.id, deleted: false, ...scope(req, req.params.module) }, { $set: { deleted: true, updatedDate: new Date() } });
  if (!record) return res.status(404).json({ code: 'notFound' });
  await notifyRecordActivity({ module: req.params.module, record, actorId: req.actor._id, type: 'record_deleted' });
  res.json({ success: true });
}));
router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const failures = require('../../middelwares/securityHeaders');
  if (failures.databaseUnavailable(error)) return failures.errorHandler(error, req, res, next);
  const status = error.code === 11000 ? 409 : error.status || (error.name === 'ValidationError' || error.name === 'CastError' || error instanceof multer.MulterError ? 400 : 500);
  if (status === 500) console.error('Estate API:', error.message);
  res.status(status).json({ code: error.code === 11000 ? 'duplicate' : (typeof error.code === 'string' ? error.code : status === 500 ? 'serverError' : 'invalid'), field: error.field });
});
module.exports = router;
module.exports.buildPayload = payload;
