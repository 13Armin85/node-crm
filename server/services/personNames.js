const nameText = value => typeof value === 'string' ? value.replace(/\b(?:undefined|null)\b/gi, '').replace(/\s+/g, ' ').trim() : '';
const joinName = (...parts) => parts.map(nameText).filter(Boolean).join(' ');
const joinPersonName = (given, family) => {
  const first = nameText(given), last = nameText(family);
  return first && last && first.endsWith(' ' + last) ? first : joinName(first, last);
};
const contactName = record => {
  const first = nameText(record?.firstName), last = nameText(record?.lastName);
  return first && last ? joinPersonName(first, last) : nameText(record?.fullName) || joinPersonName(first, last);
};
const leadFullName = lead => joinPersonName(lead?.leadName, lead?.leadLastName) || nameText(lead?.fullName);
function transferredName(name, record, depth = 0) {
  let result = nameText(name);
  if (depth > 2) return result;
  for (const source of [...(Array.isArray(record?.convertedLeads) ? record.convertedLeads : []), ...(Array.isArray(record?.convertedContacts) ? record.convertedContacts : [])]) {
    const values = source?.values || {};
    const candidate = transferredName(source?.leadId ? leadFullName(values) || contactName(values) : contactName(values) || leadFullName(values), values, depth + 1);
    if (candidate && (!result || result === nameText(values.leadName) || result === nameText(values.firstName)
      || result === nameText(values.fullName))) result = candidate;
  }
  return result;
}
const contactFullName = contact => transferredName(contactName(contact), contact);
const personFullName = record => record?.customerType === 'COMPANY' ? nameText(record.companyName) || contactName(record)
  : transferredName(contactName(record) || leadFullName(record), record);
const opportunityFullName = record => typeof record?.opportunityName === 'string' ? transferredName(record.opportunityName, record) : '';

const mongoText = value => ({ $cond: [{ $eq: [{ $type: value }, 'string'] }, { $trim: { input: value } }, ''] });
const mongoFirst = (...values) => values.reduceRight((fallback, value) => ({ $cond: [{ $ne: [value, ''] }, value, fallback] }), '');
function mongoJoin(given, family) {
  const suffixLength = { $add: [{ $strLenCP: '$$last' }, 1] };
  return { $let: { vars: { first: given, last: family }, in: { $cond: [{ $and: [
    { $ne: ['$$last', ''] }, { $gt: [{ $strLenCP: '$$first' }, suffixLength] },
    { $eq: [{ $substrCP: ['$$first', { $max: [0, { $subtract: [{ $strLenCP: '$$first' }, suffixLength] }] }, suffixLength] }, { $concat: [' ', '$$last'] }] },
  ] }, '$$first', { $trim: { input: { $concat: ['$$first', ' ', '$$last'] } } }] } } };
}
function mongoPersonName(path, kind = 'contact') {
  const first = mongoText(path + (kind === 'lead' ? '.leadName' : '.firstName'));
  const last = mongoText(path + (kind === 'lead' ? '.leadLastName' : '.lastName'));
  const joined = mongoJoin(first, last);
  if (kind === 'lead') return mongoFirst(joined, mongoText(path + '.fullName'));
  const stored = mongoText(path + '.fullName');
  const base = { $cond: [{ $and: [{ $ne: [first, ''] }, { $ne: [last, ''] }] }, joined, mongoFirst(stored, joined)] };
  if (kind === 'user') return mongoFirst(base, mongoText(path + '.username'));
  const source = name => mongoText({ $ifNull: [{ $arrayElemAt: [{ $ifNull: [path + '.convertedLeads.values.' + name, []] }, 0] }, ''] });
  const expanded = { $let: { vars: { base, sourceFirst: source('leadName'), sourceLast: source('leadLastName') }, in: {
    $cond: [{ $and: [{ $ne: ['$$sourceLast', ''] }, { $or: [{ $eq: ['$$base', ''] }, { $eq: ['$$base', '$$sourceFirst'] }] }] }, mongoJoin('$$sourceFirst', '$$sourceLast'), '$$base'],
  } } };
  return { $cond: [{ $eq: [path + '.customerType', 'COMPANY'] }, mongoFirst(mongoText(path + '.companyName'), expanded), mongoFirst(expanded, mongoText(path + '.companyName'))] };
}

// Cover ordinary forms, imports, conversions and partial name edits.
function contactNames(schema) {
  schema.pre('validate', function () {
    if (this.isNew || this.isModified('firstName') || this.isModified('lastName')) this.fullName = joinPersonName(this.firstName, this.lastName) || contactFullName(this);
  });
  schema.pre('insertMany', function (next, records) {
    for (const record of records) record.fullName = joinPersonName(record.firstName, record.lastName) || contactFullName(record);
    next();
  });
  for (const operation of ['findOneAndUpdate', 'updateOne']) schema.pre(operation, async function () {
    const update = this.getUpdate() || {};
    const changes = { ...update, ...update.$set, ...update.$setOnInsert };
    const unset = update.$unset || {};
    if (!['firstName', 'lastName'].some(key => key in changes || key in unset)) return;
    const previous = await this.model.findOne(this.getFilter()).select('firstName lastName fullName').lean();
    const merged = { ...previous, ...changes };
    for (const key of Object.keys(unset)) delete merged[key];
    const fullName = joinPersonName(merged.firstName, merged.lastName) || contactFullName(merged);
    if (Object.keys(update).some(key => key.startsWith('$'))) {
      update.$set = { ...update.$set, fullName };
      if (update.$unset) delete update.$unset.fullName;
      if (update.$setOnInsert) delete update.$setOnInsert.fullName;
    } else update.fullName = fullName;
    this.setUpdate(update);
  });
  // Existing contacts acquire the same display name without rewriting their data.
  for (const operation of ['find', 'findOne']) schema.post(operation, function (result) {
    for (const record of Array.isArray(result) ? result : result ? [result] : []) {
      const name = contactFullName(record);
      if (name) record.fullName = name;
    }
  });
}
module.exports = { nameText, joinName, joinPersonName, leadFullName, contactFullName, personFullName, opportunityFullName, transferredName, mongoPersonName, contactNames };
