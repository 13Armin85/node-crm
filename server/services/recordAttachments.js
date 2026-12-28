const mongoose = require('mongoose');
const path = require('node:path');
const { mutate } = require('./documentMutationQueue');
const { withinRoot } = require('./secureFiles');
const root = path.resolve(__dirname, '../uploads/estate');
const entities = { Properties: 'Property', Residences: 'Residence', Contacts: 'Contact', Leads: 'Lead', Opportunities: 'Opportunity', PartnerCustomers: 'PartnerCustomer', Tasks: 'Task', Meetings: 'Meeting', Calls: 'Call', Emails: 'Email', Invoices: 'Invoice', Quotes: 'Quote' };
const categories = { Property: 'PROPERTIES', Residence: 'RESIDENCES', Contact: 'CONTACTS', Lead: 'LEADS', Opportunity: 'OPPORTUNITIES', PartnerCustomer: 'PARTNER_CUSTOMERS', Task: 'TASKS', Meeting: 'MEETINGS', Call: 'CALLS', Email: 'EMAILS', Invoice: 'INVOICES', Quote: 'QUOTES' };
const validId = value => /^[a-f\d]{24}$/i.test(String(value || ''));
function attachmentIds(value, ids = new Set()) {
  if (Array.isArray(value)) for (const item of value) attachmentIds(item, ids);
  else if (value && typeof value === 'object') {
    const id = value.id || value._id;
    if (validId(id) && (value.name || value.storageName || value.url)) ids.add(String(id));
    else for (const item of Object.values(value)) attachmentIds(item, ids);
  }
  return ids;
}
async function syncRecordAttachments(moduleName, input) {
  const entityType = entities[moduleName], File = mongoose.models.EstateFile;
  if (!entityType || !File) return;
  const record = input.toObject ? input.toObject() : input;
  const ids = [...attachmentIds([record.files, record.customFields])];
  const Document = require('../model/schema/document');
  return mutate(async () => {
    const stored = ids.length ? await File.find({ _id: { $in: ids }, deleted: { $ne: true } }).lean() : [];
    const source = { entityType, entityId: record._id };
    const folders = await Document.find({ deleted: false, 'file.attachmentRecords': { $elemMatch: source } });
    for (const folder of folders) {
      for (const file of folder.file) {
        if (!file.sourceFileId || ids.includes(String(file.sourceFileId))) continue;
        file.attachmentRecords = file.attachmentRecords.filter(item => item.entityType !== entityType || String(item.entityId) !== String(record._id));
        file.relatedRecords = file.relatedRecords.filter(item => item.entityType !== entityType || String(item.entityId) !== String(record._id));
        if (!file.attachmentRecords.length) file.deleted = true;
        else if (file.entityType === entityType && String(file.entityId) === String(record._id)) {
          file.entityType = file.attachmentRecords[0].entityType; file.entityId = file.attachmentRecords[0].entityId;
          file.category = categories[file.entityType];
        }
      }
      await folder.save();
    }
    for (const storedFile of stored) {
      const safePath = withinRoot(root, path.join(root, storedFile.storageName || ''));
      if (!safePath) continue;
      let folder = await Document.findOne({ deleted: false, 'file.sourceFileId': storedFile._id });
      let file = folder?.file.find(item => String(item.sourceFileId) === String(storedFile._id));
      if (!folder) {
        folder = await Document.findOne({ createBy: storedFile.createBy, isRoot: true, deleted: false });
        if (!folder) folder = new Document({ folderName: '__ROOT__', isRoot: true, createBy: storedFile.createBy, file: [] });
      }
      if (!file) {
        folder.file.push({ _id: storedFile._id, sourceFileId: storedFile._id, path: safePath,
          fileName: storedFile.name, size: storedFile.size, mimeType: storedFile.mimeType,
          contentHash: storedFile.contentHash, createOn: storedFile.uploadedAt,
          entityType, entityId: record._id, category: categories[entityType], relatedRecords: [], attachmentRecords: [] });
        file = folder.file.at(-1);
      }
      file.deleted = false;
      for (const field of ['relatedRecords', 'attachmentRecords']) {
        if (!file[field].some(item => item.entityType === entityType && String(item.entityId) === String(record._id))) file[field].push(source);
      }
      await folder.save();
    }
  });
}
function recordAttachments(schema, { moduleName }) {
  if (!schema.path('customFields')) schema.add({ customFields: { type: mongoose.Schema.Types.Mixed, default: {} } });
  schema.pre('save', function () { this.$locals.syncAttachments = this.isModified('files') || this.isModified('customFields'); });
  schema.post('save', async function (record) { if (this.$locals.syncAttachments) await syncRecordAttachments(moduleName, record); });
  schema.post(['findOneAndUpdate', 'updateOne'], async function () {
    const update = this.getUpdate() || {};
    const keys = [...Object.keys(update), ...Object.keys(update.$set || {}), ...Object.keys(update.$unset || {}), ...Object.keys(update.$push || {}), ...Object.keys(update.$pull || {})];
    if (!keys.some(key => /^(files|customFields)(\.|$)/.test(key))) return;
    const record = await this.model.findOne(this.getQuery()).lean();
    if (record) await syncRecordAttachments(moduleName, record);
  });
}
// Document-center deletion removes the same attachment from its record fields.
async function detachRecordAttachments(file) {
  if (!file.sourceFileId) return;
  const strip = value => Array.isArray(value) ? value.filter(item => String(item?.id || item?._id) !== String(file.sourceFileId)).map(strip)
    : value && typeof value === 'object' && !value._bsontype && !(value instanceof Date)
      ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, strip(item)])) : value;
  for (const source of file.attachmentRecords || []) {
    const moduleName = Object.keys(entities).find(name => entities[name] === source.entityType);
    const Model = mongoose.models[moduleName];
    if (!Model) continue;
    const record = await Model.findById(source.entityId).select('files customFields').lean();
    if (record) await Model.collection.updateOne({ _id: record._id }, { $set: { ...(record.files ? { files: strip(record.files) } : {}), customFields: strip(record.customFields || {}) } });
  }
  await mongoose.model('EstateFile').updateOne({ _id: file.sourceFileId }, { $set: { deleted: true }, $unset: { contentHash: '' } });
}
module.exports = { recordAttachments, syncRecordAttachments, detachRecordAttachments };
