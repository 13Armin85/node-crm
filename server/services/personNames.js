const joinName = (...parts) => parts.filter(part => typeof part === 'string' && part.trim()).map(part => part.trim()).join(' ');
const leadFullName = lead => joinName(lead.leadName, lead.leadLastName);
const contactFullName = contact => joinName(contact.firstName, contact.lastName) || contact.fullName || '';

// Cover ordinary forms, imports, conversions and partial name edits.
function contactNames(schema) {
  schema.pre('validate', function () {
    if (this.isNew || this.isModified('firstName') || this.isModified('lastName')) this.fullName = contactFullName(this);
  });
  schema.pre('insertMany', function (next, records) {
    for (const record of records) record.fullName = contactFullName(record);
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
    const fullName = contactFullName(merged);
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
module.exports = { joinName, leadFullName, contactFullName, contactNames };
