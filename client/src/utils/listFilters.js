import { getIn } from 'formik';
import { formLabel, formValue } from './formValue';
import { matchesSearch, normalizeSearchText } from './searchText';
import { leadFullName, personFullName, opportunityFullName } from './personNames';

export function listFilterKey(value = '') {
  const key = String(value).replace(/Search$/, '');
  return ({ contact: 'Contacts', Contact: 'Contacts', lead: 'Leads', Lead: 'Leads', Meeting: 'Meetings',
    Email: 'Emails', Opprtunity: 'Opportunities', Account: 'Partner Customers', quotes: 'Quotes', invoice: 'Invoices', template: 'Email Template' })[key] || key;
}
const identityFields = ['firstName', 'lastName', 'fullName', 'leadName', 'leadLastName', 'email', 'leadEmail', 'phoneNumber', 'mobileNumber', 'leadPhoneNumber', 'leadMobile'];
const identityValues = record => identityFields.map(name => record?.[name]).filter(value => typeof value === 'string' || typeof value === 'number');
export function buildListSearchIndex(records, columns = []) {
  const searchable = columns.filter(column => column?.accessor && column.accessor !== 'action');
  return records.map(item => {
    const values = searchable.length ? searchable.map(column => {
      const value = typeof column.accessor === 'function' ? column.accessor(item) : getIn(item, column.accessor);
      return typeof value === 'object' ? formLabel(value) : value;
    }) : Object.values(item).filter(value => ['string', 'number'].includes(typeof value));
    values.push(...identityValues(item));
    values.push(personFullName(item), opportunityFullName(item));
    for (const source of [...(item.convertedLeads || []), ...(item.convertedContacts || [])]) values.push(...identityValues(source.values));
    return { record: item, text: values.map(value => normalizeSearchText(value).replace(/\s/g, '')).join('\n') };
  });
}
export function searchListIndex(index, query) {
  const terms = normalizeSearchText(query).split(' ').filter(Boolean);
  return index.filter(item => terms.every(term => item.text.includes(term))).map(item => item.record);
}
export function filterListText(records, query, columns = []) {
  if (!String(query || '').trim()) return records;
  return searchListIndex(buildListSearchIndex(records, columns), query);
}
export function filterListFields(records, values = {}, fields = []) {
  if (!Object.values(values).some(value => value != null && value !== '')) return records;
  return records.filter(record => fields.every(field => {
    let value = getIn(record, field.name) ?? getIn(record, `customFields.${field.name}`);
    if (field.kind !== 'CUSTOM_FIELD' && field.name === 'leadName') value = leadFullName(record);
    if (field.kind !== 'CUSTOM_FIELD' && field.name === 'fullName') value = personFullName(record);
    const selected = values[field.name];
    if (['date', 'datetime', 'datetime-local'].includes(field.type)) {
      const from = values[`from${field.name}`], to = values[`to${field.name}`];
      if (!from && !to) return true;
      const date = new Date(value);
      if (!value || !Number.isFinite(date.getTime())) return false;
      const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      return (!from || day >= from) && (!to || day <= to);
    }
    if (selected == null || selected === '') return true;
    if (field.type === 'select' || field.ref || field.relation) {
      return (Array.isArray(value) ? value : [value]).some(item => String(formValue(item)) === String(formValue(selected)));
    }
    return matchesSearch([typeof value === 'object' ? formLabel(value) : value], selected);
  }));
}
