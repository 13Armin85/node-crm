const { test } = require('node:test');
const assert = require('node:assert/strict');
const { leadFullName, contactFullName, personFullName, opportunityFullName } = require('../services/personNames');
test('person labels keep complete names, companies and historical conversion identities', () => {
  const source = { leadId: 'original', values: { leadName: 'Ali', leadLastName: 'Karimi' } };
  assert.equal(leadFullName({ leadName: ' Ali ', leadLastName: ' Karimi ' }), 'Ali Karimi');
  assert.equal(leadFullName({ leadName: 'Ali Karimi', leadLastName: 'Karimi' }), 'Ali Karimi');
  assert.equal(contactFullName({ firstName: 'Ali', lastName: 'Karimi', fullName: 'Ali' }), 'Ali Karimi');
  assert.equal(contactFullName({ firstName: 'Ali', fullName: 'Ali Karimi' }), 'Ali Karimi');
  assert.equal(contactFullName({ fullName: 'Ali', convertedLeads: [source] }), 'Ali Karimi');
  assert.equal(opportunityFullName({ opportunityName: 'Ali', convertedLeads: [source] }), 'Ali Karimi');
  assert.equal(opportunityFullName({ opportunityName: 'Villa Sale', convertedLeads: [source] }), 'Villa Sale');
  assert.equal(contactFullName({ fullName: 'Own Name', convertedLeads: [source] }), 'Own Name');
  assert.equal(personFullName({ customerType: 'COMPANY', companyName: 'Company', firstName: 'Ali', lastName: 'Karimi' }), 'Company');
  assert.equal(contactFullName({ fullName: 'Own Name', convertedLeads: [null] }), 'Own Name');
});
