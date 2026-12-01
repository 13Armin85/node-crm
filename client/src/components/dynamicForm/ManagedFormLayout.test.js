import React from 'react';
import { Grid, GridItem, Input, Select, FormLabel } from '@chakra-ui/react';
import { renderToStaticMarkup } from 'react-dom/server';
import ManagedFormLayout from './ManagedFormLayout';
import { LocalizedText } from 'i18n/runtime';

test('renders native option labels as text rather than React objects', () => {
  const view = renderToStaticMarkup(
    <ManagedFormLayout moduleName="Invoices" formik={{ values: {} }}>
      <select name="status" defaultValue="Paid">
        <option value="Paid"><LocalizedText text="Paid" /></option>
      </select>
    </ManagedFormLayout>,
  );

  expect(view).toContain('>Paid</option>');
  expect(view).not.toContain('[object Object]');
  expect(view).not.toContain('undefined');
});

test('related record fields use a name picker even without development component names', () => {
  const id = '6ad5cede20944f7bf63f495d';
  const definition = { fields: [{ name: 'assignTo', kind: 'SYSTEM_FIELD', type: 'select', relation: 'Contacts' }] };
  const displayName = Select.displayName;
  Select.displayName = undefined;
  try {
    const view = renderToStaticMarkup(<ManagedFormLayout moduleName="Tasks" definition={definition} formik={{ values: { assignTo: id } }}>
      <GridItem><Select name="assignTo" value={id} onChange={() => {}}><option value={id}>{id}</option></Select></GridItem>
    </ManagedFormLayout>);
    expect(view).toContain('role="combobox"');
    expect(view).not.toContain(id);
  } finally { Select.displayName = displayName; }
});

test('disabled fields remove the complete Chakra grid item without hiding neighboring fields', () => {
  const definition = { fields: [
    { name: 'description', kind: 'SYSTEM_FIELD', enabled: false, type: 'text' },
    { name: 'title', kind: 'SYSTEM_FIELD', type: 'text', label: { en: 'Configured title' } },
  ] };
  const view = renderToStaticMarkup(<ManagedFormLayout moduleName="Invoices" definition={definition} formik={{ values: {} }}>
    <Grid><GridItem data-testid="hidden-row"><FormLabel>Old description</FormLabel><Input name="description" /></GridItem>
      <GridItem><FormLabel>Old title</FormLabel><Input name="title" /></GridItem></Grid>
  </ManagedFormLayout>);
  expect(view).not.toContain('hidden-row');
  expect(view).not.toContain('Old description');
  expect(view).toContain('name="title"');
  expect(view).toContain('Configured title');
});

test('a container with several fields keeps its visible children', () => {
  const definition = { fields: [{ name: 'hidden', kind: 'SYSTEM_FIELD', enabled: false }] };
  const view = renderToStaticMarkup(<ManagedFormLayout moduleName="Invoices" definition={definition} formik={{ values: {} }}>
    <GridItem><GridItem><Input name="hidden" /></GridItem><GridItem><Input name="visible" /></GridItem></GridItem>
  </ManagedFormLayout>);
  expect(view).not.toContain('name="hidden"');
  expect(view).toContain('name="visible"');
});

test('a required managed field shows its configured error below the input after submit', () => {
  const definition = { fields: [{ name: 'title', kind: 'SYSTEM_FIELD', required: true, label: { en: 'Title' }, validationMessage: { en: 'Please enter a title' } }] };
  const view = renderToStaticMarkup(<ManagedFormLayout moduleName="Invoices" definition={definition} formik={{ values: {}, errors: { title: 'required' }, touched: {}, submitCount: 1 }}>
    <Grid><GridItem><FormLabel>Title</FormLabel><Input name="title" /></GridItem></Grid>
  </ManagedFormLayout>);
  expect(view).toContain('Please enter a title');
  expect(view.indexOf('name="title"')).toBeLessThan(view.indexOf('Please enter a title'));
  expect(view).toContain('aria-invalid="true"');
});


test('removed system fields stay hidden and changed widget types use their configuration', () => {
  const definition = { removedFields: ['deletedField'], fields: [
    { name: 'notes', kind: 'SYSTEM_FIELD', storageType: 'text', type: 'textarea', order: 2, label: { en: 'Updated notes' } },
  ] };
  const view = renderToStaticMarkup(<ManagedFormLayout moduleName="Invoices" definition={definition} formik={{ values: { notes: 'Existing notes' }, errors: {} }}>
    <Grid><GridItem><FormLabel>Deleted field</FormLabel><Input name="deletedField" /></GridItem>
      <GridItem><FormLabel>Old notes</FormLabel><Input name="notes" /></GridItem></Grid>
  </ManagedFormLayout>);
  expect(view).not.toContain('name="deletedField"');
  expect(view).not.toContain('Deleted field');
  expect(view).toContain('<textarea');
  expect(view).toContain('Updated notes');
  expect(view).toContain('Existing notes');
});

test('production Chakra selects use the latest configured stages and preserve a historical value', () => {
  const definition = { moduleName: 'Opportunities', fields: [{ name: 'salesStage', kind: 'SYSTEM_FIELD', type: 'select', allowUnlistedOptions: true,
    options: [{ value: 'CUSTOM_NEW', label: { en: 'New sales stage' } }] }] };
  const displayName = Select.displayName;
  Select.displayName = undefined;
  try {
    const view = renderToStaticMarkup(<ManagedFormLayout moduleName="Opportunities" definition={definition} formik={{ values: { salesStage: 'Historical stage' } }}>
      <GridItem><Select name="salesStage" value="Historical stage" onChange={() => {}}><option value="Prospecting">Old hardcoded option</option></Select></GridItem>
    </ManagedFormLayout>);
    expect(view).toContain('New sales stage');
    expect(view).toMatch(/<option[^>]*selected=""[^>]*>Historical stage<\/option>/);
    expect(view).not.toContain('Old hardcoded option');
  } finally { Select.displayName = displayName; }
});
