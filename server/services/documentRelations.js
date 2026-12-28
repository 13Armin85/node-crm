const { readScope } = require('./recordAccess');
const { objectId } = require('./estateValidation');
const { optionLabel } = require('./relationSearch');
const types = () => ({
  Property: [require('../model/schema/property').Property, 'Properties'],
  Residence: [require('../model/schema/residence'), 'Residences'],
  Contact: [require('../model/schema/contact').Contact, 'Contacts'],
  Lead: [require('../model/schema/lead').Lead, 'Leads'],
  Opportunity: [require('../model/schema/opprtunity'), 'Opportunities'],
  PartnerCustomer: [require('../model/schema/partnerCustomer'), 'Partner Customers'],
  Task: [require('../model/schema/task'), 'Tasks'],
  Meeting: [require('../model/schema/meeting'), 'Meetings'],
  Call: [require('../model/schema/phoneCall'), 'Calls'],
  Email: [require('../model/schema/email'), 'Emails'],
  Invoice: [require('../model/schema/invoices'), 'Invoices'],
  Quote: [require('../model/schema/quotes'), 'Quotes'],
});
const linkFields = { Property: 'linkProperty', Contact: 'linkContact', Lead: 'linkLead',
  Opportunity: 'linkOpportunity', PartnerCustomer: 'linkPartnerCustomer' };
// Legacy record upload forms encode an unselected relation as multipart "false".
const selectedLink = value => Boolean(value) && value !== 'false';
const fail = (code, status = 400) => { throw Object.assign(new Error(code), { code, status }); };
const customerModules = { Contact: 'Contacts', Lead: 'Leads', Opportunity: 'Opportunities' };
const customerTypes = Object.fromEntries(Object.entries(customerModules).map(([type, moduleName]) => [moduleName, type]));

// Resolve explicit business relationships, never names, agents or a shared
// property. Keep one physical file and reuse its id in every related view.
async function automaticRelations(req, type, id, selectedRecord) {
  req.documentRelationCache ||= new Map();
  const key = type + ':' + id;
  if (!req.documentRelationCache.has(key)) req.documentRelationCache.set(key, (async () => {
    const record = selectedRecord || await findRecord(req, type, id, true);
    const candidates = new Map();
    const add = (entityType, entityId) => {
      if (entityId && objectId(String(entityId))) candidates.set(entityType + ':' + entityId, { entityType, entityId });
    };
    add(type, record._id);
    const fields = {
      Opportunity: { Contact: ['contact', 'sourceContact'], Lead: ['lead'], Property: ['properties'], PartnerCustomer: ['accountName'] },
      Lead: { Contact: ['contact'], Property: ['associatedListing'], PartnerCustomer: ['partnerCustomer'], Opportunity: ['relatedOpportunities'] },
      Contact: { Property: ['interestProperty', 'relatedProperties'], PartnerCustomer: ['partnerCustomer'], Lead: ['relatedLeads'], Opportunity: ['relatedOpportunities'] },
      Property: { Contact: ['propertyOwner', 'relatedContacts'], Lead: ['relatedLeads'], Opportunity: ['relatedOpportunities'], PartnerCustomer: ['partnerCustomers'] },
      PartnerCustomer: { Contact: ['contacts'], Lead: ['leads'], Property: ['properties'], Opportunity: ['opportunities'] },
      Task: { Contact: ['assignTo'], Lead: ['assignToLead', 'leadCallFor'], Opportunity: ['opportunity'] },
      Meeting: { Contact: ['attendes'], Lead: ['attendesLead'], Opportunity: ['opportunity'] },
      Call: { Contact: ['createByContact'], Lead: ['createByLead'], Opportunity: ['opportunity'], Property: ['property'] },
      Email: { Contact: ['createByContact'], Lead: ['createByLead'], Opportunity: ['opportunity'], Property: ['property'] },
      Invoice: { Contact: ['contact'], PartnerCustomer: ['account'], Property: ['property'], Quote: ['quotesId'] },
      Quote: { Contact: ['contact'], Lead: ['lead'], Opportunity: ['opportunity'], Property: ['property'] },
    };
    const addFields = (sourceType, source) => {
      for (const [entityType, names] of Object.entries(fields[sourceType] || {})) {
        for (const name of names) for (const value of [].concat(source[name] || [])) add(entityType, value);
      }
    };
    addFields(type, record);
    const seeds = customerModules[type] ? [{ entityType: type, entityId: id }]
      : ['Task', 'Meeting', 'Call', 'Email', 'Invoice', 'Quote'].includes(type)
        ? [...candidates.values()].filter(item => customerModules[item.entityType]) : [];
    for (const seed of seeds) {
      const history = await require('./customerHistory').customerHistory(customerModules[seed.entityType], seed.entityId, req);
      for (const [moduleName, records] of Object.entries(history)) {
        for (const item of records.values()) if (!item.deleted) { add(customerTypes[moduleName], item._id); addFields(customerTypes[moduleName], item); }
      }
    }
    if (['Property', 'Residence'].includes(type)) { add('Lead', record.sale?.lead); add('PartnerCustomer', record.sale?.partnerCustomer); }
    const reverse = type === 'Property' ? {
      Contact: { $or: [{ interestProperty: record._id }, { relatedProperties: record._id }] },
      Lead: { associatedListing: record._id }, Opportunity: { properties: record._id },
    } : type === 'PartnerCustomer' ? {
      Contact: { partnerCustomer: record._id }, Lead: { partnerCustomer: record._id },
      Opportunity: { accountName: record._id }, Property: { $or: [{ 'sale.partnerCustomer': record._id }, { partnerCustomers: record._id }] },
    } : type === 'Residence' ? { Property: { residence: record._id } } : {};
    await Promise.all(Object.entries(reverse).map(async ([entityType, query]) => {
      const [Model, moduleName] = types()[entityType];
      const records = await Model.find(readScope(req, req.actor, moduleName, { ...query, deleted: false })).select('_id').lean();
      for (const item of records) add(entityType, item._id);
    }));
    // Activities and billing documents linked to this customer share the same
    // document view; they do not merge unrelated customers into the history.
    await Promise.all(['Task', 'Meeting', 'Call', 'Email', 'Invoice', 'Quote'].map(async entityType => {
      const clauses = [];
      for (const [targetType, names] of Object.entries(fields[entityType])) {
        if (!['Contact', 'Lead', 'Opportunity', 'Property', 'PartnerCustomer'].includes(targetType)) continue;
        const ids = [...candidates.values()].filter(item => item.entityType === targetType).map(item => item.entityId);
        if (ids.length) for (const name of names) clauses.push({ [name]: { $in: ids } });
      }
      if (!clauses.length) return;
      const [Model, moduleName] = types()[entityType];
      const records = await Model.find(readScope(req, req.actor, moduleName, { deleted: false, $or: clauses })).select('_id').lean();
      for (const item of records) add(entityType, item._id);
    }));
    // Validate every inferred relation against the current actor's read scope.
    const resolved = await Promise.all(Object.entries(types()).map(async ([entityType, [Model, moduleName]]) => {
      const ids = [...candidates.values()].filter(item => item.entityType === entityType).map(item => item.entityId);
      if (!ids.length) return [];
      const records = await Model.find(readScope(req, req.actor, moduleName, { _id: { $in: ids }, deleted: false })).lean();
      return records.map(item => ({ entityType, entityId: item._id, label: optionLabel(item) }));
    }));
    return resolved.flat();
  })());
  return req.documentRelationCache.get(key);
}
async function findRecord(req, type, id, includeConverted = false) {
  if (!types()[type] || !objectId(String(id))) fail('invalid');
  const [Model, moduleName] = types()[type];
  const active = includeConverted && type === 'Lead' ? { $or: [{ deleted: false }, { 'conversion.completedAt': { $type: 'date' } }] } : { deleted: false };
  const record = await Model.findOne(readScope(req, req.actor, moduleName, { _id: id, ...active })).lean();
  if (!record) fail('relationNotFound', 404);
  return record;
}
async function relatedOptions(req, type, id, selectedRecord) {
  const record = selectedRecord || await findRecord(req, type, id);
  const result = { contacts: [], properties: [] };
  const option = item => ({ value: String(item._id), label: optionLabel(item) });
  if (type === 'Property' && record.propertyOwner) {
    const [Contact, moduleName] = types().Contact;
    result.contacts = (await Contact.find(readScope(req, req.actor, moduleName,
      { _id: record.propertyOwner, deleted: false })).lean()).map(option);
  }
  if (['Contact', 'Lead'].includes(type)) {
    const [Property, moduleName] = types().Property;
    const ids = type === 'Lead' ? [record.associatedListing].filter(Boolean)
      : [...(record.interestProperty || []), ...(record.relatedProperties || [])];
    const relation = type === 'Lead' ? { $or: [{ _id: { $in: ids } }, { relatedLeads: record._id }] }
      : { $or: [{ _id: { $in: ids } }, { propertyOwner: record._id }, { relatedContacts: record._id }] };
    result.properties = (await Property.find(readScope(req, req.actor, moduleName, { deleted: false, ...relation })).lean()).map(option);
  }
  return result;
}
async function documentRelations(req, primary) {
  if (!primary.entityId) {
    if (Object.values(linkFields).some(field => selectedLink(req.body[field]))) fail('invalid');
    return primary;
  }
  const record = await findRecord(req, primary.entityType, primary.entityId);
  const result = { ...primary, relatedRecords: [{ entityType: primary.entityType,
    entityId: record._id, label: optionLabel(record) }] };
  const options = await relatedOptions(req, primary.entityType, primary.entityId, record);
  for (const [type, field] of Object.entries(linkFields)) {
    const id = req.body[field];
    if (!selectedLink(id) || type === primary.entityType) continue;
    const allowed = type === 'Contact' ? options.contacts : type === 'Property' ? options.properties : [];
    const selected = allowed.find(option => option.value === String(id));
    if (!selected) fail('relationNotFound');
    result[field] = id;
    result.relatedRecords.push({ entityType: type, entityId: id, label: selected.label });
  }
  return result;
}
async function hydrateDocumentRelations(req, files) {
  const registry = types();
  files = await Promise.all(files.map(async file => {
    const root = file.entityType && file.entityId ? file : file.relatedRecords?.[0]
      || Object.entries(linkFields).filter(([, field]) => file[field]).map(([entityType, field]) => ({ entityType, entityId: file[field] }))[0];
    if (!root || !registry[root.entityType] || !objectId(String(root.entityId))) return file;
    try {
      const automatic = await automaticRelations(req, root.entityType, root.entityId);
      return { ...file, relatedRecords: [...(file.relatedRecords || []), ...automatic] };
    } catch (error) {
      // Deleted/inaccessible source records must not hide an otherwise readable file.
      if (error.code === 'relationNotFound') return file;
      throw error;
    }
  }));
  const relations = file => {
    const entries = [...(file.relatedRecords || []), ...(file.attachmentRecords || [])];
    if (file.entityType && file.entityId) entries.push({ entityType: file.entityType, entityId: file.entityId });
    for (const [entityType, field] of Object.entries(linkFields)) if (file[field]) entries.push({ entityType, entityId: file[field] });
    const seen = new Set();
    return entries.filter(record => {
      const key = record.entityType + ':' + record.entityId;
      if (!registry[record.entityType] || !objectId(String(record.entityId)) || seen.has(key)) return false;
      seen.add(key); return true;
    });
  };
  const names = new Map();
  await Promise.all(Object.entries(registry).map(async ([type, [Model, moduleName]]) => {
    const ids = [...new Set(files.flatMap(relations).filter(record => record.entityType === type).map(record => String(record.entityId)))];
    if (!ids.length) return;
    const records = await Model.find(readScope(req, req.actor, moduleName, { _id: { $in: ids }, deleted: false }))
      .select('title name agenda subject recipient invoiceNumber quoteNumber customerType companyName fullName firstName lastName email leadName leadLastName leadEmail opportunityName propertyAddress convertedLeads convertedContacts').lean();
    for (const record of records) names.set(type + ':' + record._id, optionLabel(record));
  }));
  return files.map(file => ({ ...file, relatedRecords: relations(file).map(record => ({ ...record,
    label: names.get(record.entityType + ':' + record.entityId) || record.label || '' })) }));
}
module.exports = { relatedOptions, documentRelations, hydrateDocumentRelations };
