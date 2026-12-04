export const nameText = value => typeof value === 'string'
  ? value.replace(/\b(?:undefined|null)\b/gi, '').replace(/\s+/g, ' ').trim() : '';
export const joinPersonName = (given, family) => {
  const first = nameText(given), last = nameText(family);
  return first && last && first.endsWith(' ' + last) ? first : [first, last].filter(Boolean).join(' ');
};
const contactName = record => {
  const first = nameText(record?.firstName), last = nameText(record?.lastName);
  return first && last ? joinPersonName(first, last) : nameText(record?.fullName) || joinPersonName(first, last);
};
const leadName = record => joinPersonName(record?.leadName, record?.leadLastName);
// Old transfers may have saved only the given name. Recover its matching source
// name without renaming a destination that has its own different name/title.
export function transferredName(name, record, depth = 0) {
  let result = nameText(name);
  if (depth > 2) return result;
  for (const source of [...(Array.isArray(record?.convertedLeads) ? record.convertedLeads : []), ...(Array.isArray(record?.convertedContacts) ? record.convertedContacts : [])]) {
    const values = source?.values || {};
    const candidate = transferredName(source?.leadId ? leadName(values) || contactName(values) : contactName(values) || leadName(values), values, depth + 1);
    if (candidate && (!result || result === nameText(values.leadName) || result === nameText(values.firstName)
      || result === nameText(values.fullName))) result = candidate;
  }
  return result;
}
export const leadFullName = record => leadName(record) || nameText(record?.fullName);
export const personFullName = record => record?.customerType === 'COMPANY'
  ? nameText(record.companyName) || contactName(record)
  : transferredName(contactName(record) || leadName(record), record);
export const opportunityFullName = record => typeof record?.opportunityName === 'string' ? transferredName(record.opportunityName, record) : '';
