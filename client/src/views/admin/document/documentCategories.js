export const categories = [
  { value: 'GENERAL', label: 'General' },
  { value: 'PROPERTIES', label: 'Properties', entityType: 'Property' },
  { value: 'RESIDENCES', label: 'Residences', entityType: 'Residence' },
  { value: 'LEADS', label: 'Leads', entityType: 'Lead' },
  { value: 'OPPORTUNITIES', label: 'Opportunities', entityType: 'Opportunity' },
  { value: 'PARTNER_CUSTOMERS', label: 'Partner Customers', entityType: 'PartnerCustomer' },
  { value: 'CONTACTS', label: 'Contacts', entityType: 'Contact' },
  { value: 'INVOICES', label: 'Invoices', entityType: 'Invoice' },
  { value: 'QUOTES', label: 'Quotes', entityType: 'Quote' },
  { value: 'TASKS', label: 'Tasks', entityType: 'Task' },
  { value: 'MEETINGS', label: 'Meetings', entityType: 'Meeting' },
  { value: 'CALLS', label: 'Calls', entityType: 'Call' },
  { value: 'EMAILS', label: 'Emails', entityType: 'Email' },
];

export const categoryOf = file => file.category
  || categories.find(category => category.entityType && category.entityType === file.entityType)?.value
  || 'GENERAL';
