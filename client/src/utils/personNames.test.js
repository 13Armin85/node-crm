import { leadFullName, personFullName, opportunityFullName } from './personNames';
import { formLabel } from './formValue';

const source = { leadId: 'original', values: { leadName: 'علی', leadLastName: 'کریمی' } };
test('full names join trimmed given names and surnames without repeating an already combined surname', () => {
  for (const record of [{ leadName: ' علی ', leadLastName: ' کریمی ' }, { leadName: 'علی کریمی', leadLastName: 'کریمی' }]) {
    expect(leadFullName(record)).toBe('علی کریمی'); expect(formLabel(record)).toBe('علی کریمی');
  }
  expect(personFullName({ firstName: 'Ada', lastName: 'Lovelace', fullName: 'Ada' })).toBe('Ada Lovelace');
  expect(personFullName({ firstName: 'Ada', fullName: 'Ada Lovelace' })).toBe('Ada Lovelace');
  expect(personFullName({ firstName: 'Ali', lastName: 'Ali' })).toBe('Ali Ali');
  expect(personFullName({ leadLastName: 'کریمی' })).toBe('کریمی');
});
test('older conversion labels recover complete names while destination names and deal titles remain intact', () => {
  expect(personFullName({ fullName: 'علی', convertedLeads: [source] })).toBe('علی کریمی');
  expect(opportunityFullName({ opportunityName: 'علی', convertedLeads: [source] })).toBe('علی کریمی');
  expect(personFullName({ fullName: 'Existing Customer', convertedLeads: [source] })).toBe('Existing Customer');
  expect(opportunityFullName({ opportunityName: 'Garden Villa Sale', convertedLeads: [source] })).toBe('Garden Villa Sale');
  expect(formLabel({ opportunityName: 'Garden Villa Sale', convertedLeads: [source] })).toBe('Garden Villa Sale');
  expect(formLabel({ fullName: 'Existing Customer', convertedLeads: [source] })).toBe('Existing Customer');
  expect(personFullName({ fullName: 'علی', convertedContacts: [{ values: { fullName: 'علی', convertedLeads: [source] } }] })).toBe('علی کریمی');
  expect(personFullName({ fullName: 'Company contact', companyName: 'Example Company', customerType: 'COMPANY', firstName: 'Ali', lastName: 'Karimi' })).toBe('Example Company');
  expect(personFullName({ fullName: 'Customer', convertedLeads: [null] })).toBe('Customer');
});
