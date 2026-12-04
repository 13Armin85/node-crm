/* eslint-disable testing-library/no-node-access, testing-library/no-unnecessary-act -- Verify list filters across refreshes and remounts. */
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import reducer, { getSearchData, setGetTagValues } from 'redux/slices/advanceSearchSlice';
import useListFilters from './useListFilters';
const fields = [{ name: 'name', type: 'text' }, { name: 'status', type: 'select' }];
const columns = [{ accessor: 'name' }, { accessor: 'status' }];
let container, store, current;
function Probe({ moduleName = 'Contacts', records }) {
  current = useListFilters({ moduleName, records, fields, columns });
  return <div>{current.data.map(row => <span key={row._id}>{row.name}</span>)}</div>;
}
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); store = configureStore({ reducer: { advanceSearchData: reducer } }); });
afterEach(() => { act(() => { ReactDOM.unmountComponentAtNode(container); }); container.remove(); });
const render = (records, moduleName) => act(() => { ReactDOM.render(<Provider store={store}><Probe records={records} moduleName={moduleName} /></Provider>, container); });

test('filters apply to fresh records after edits, deletion and remount, and stay separate for each list', () => {
  const records = [{ _id: '1', name: 'Ali', status: 'ACTIVE' }, { _id: '2', name: 'Alina', status: 'INACTIVE' }, { _id: '3', name: 'Bob', status: 'ACTIVE' }];
  render(records);
  act(() => { current.apply({ status: 'ACTIVE' }, [{ name: ['status'], value: 'Active' }]); current.setQuery('ali'); });
  expect(current.data.map(row => row._id)).toEqual(['1']);
  render([{ ...records[0], name: 'Ali edited' }, ...records.slice(1)]);
  expect(container.textContent).toBe('Ali edited');
  act(() => { ReactDOM.unmountComponentAtNode(container); });
  render([{ ...records[0], status: 'INACTIVE' }, ...records.slice(1)]);
  expect(current.query).toBe('ali'); expect(current.active).toBe(true); expect(current.data).toEqual([]);
  render(records, 'Leads'); expect(current.data).toHaveLength(3); expect(current.active).toBe(false);
  render(records.slice(1), 'Contacts'); expect(current.data).toEqual([]); expect(current.tags).toHaveLength(1);
  act(() => { current.clear(); }); expect(current.data).toHaveLength(2); expect(current.active).toBe(false);
});
test('legacy advanced filters recompute after refresh without restoring stale result rows', () => {
  const records = [{ _id: '1', firstName: 'Alice', username: 'alice@example.test' }, { _id: '2', firstName: 'Bob', username: 'bob@example.test' }];
  render(records, 'Users');
  act(() => { store.dispatch(getSearchData({ values: { firstName: 'Alice' }, allData: records, type: 'Users' })); store.dispatch(setGetTagValues([{ name: ['firstName'], value: 'Alice' }])); });
  expect(current.data.map(row => row._id)).toEqual(['1']);
  render([{ ...records[0], firstName: 'Carol' }, records[1]], 'Users');
  expect(current.data).toEqual([]); expect(current.criteria.firstName).toBe('Alice');
});

test('custom field criteria continue matching current nested values after edits', () => {
  const records = [{ _id: '1', name: 'Ali', customFields: { status: 'ACTIVE' } }, { _id: '2', name: 'Bob', customFields: { status: 'INACTIVE' } }];
  render(records);
  act(() => { current.apply({ status: 'ACTIVE' }, []); });
  expect(current.data.map(record => record._id)).toEqual(['1']);
  render([{ ...records[0], customFields: { status: 'INACTIVE' } }, records[1]]);
  expect(current.data).toEqual([]); expect(current.active).toBe(true);
});

test('advanced text filters normalize Persian names and recompute after editing a matching record', () => {
  const records = [{ _id: '1', name: 'علی کریمی' }, { _id: '2', name: 'مریم' }];
  render(records);
  act(() => { current.apply({ name: 'علي' }, [{ name: ['name'], value: 'علي' }]); });
  expect(current.data.map(record => record._id)).toEqual(['1']);
  render([{ ...records[0], name: 'رضا' }, records[1]]);
  expect(current.data).toEqual([]); expect(current.criteria.name).toBe('علي');
});

test('search finds surnames, phones and original identities after conversion even with hidden columns', () => {
  const records = [{ _id: '1', name: 'Deal', convertedLeads: [{ values: { leadName: 'علی', leadLastName: 'کریمی', leadMobile: '۰۹۱۲۳۴۵۶۷۸۹' } }] },
    { _id: '2', name: 'Contact', firstName: 'Sara', lastName: 'Yilmaz' }];
  render(records);
  for (const query of ['علي كريمي', 'کریمی', '09123456789']) {
    act(() => { current.setQuery(query); });
    expect(current.data.map(record => record._id)).toEqual(['1']);
  }
  act(() => { current.setQuery('Yilmaz'); });
  expect(current.data.map(record => record._id)).toEqual(['2']);
});

test('typing reuses record accessors instead of rebuilding the search index', () => {
  const accessor = jest.fn(record => record.name);
  const indexedColumns = [{ accessor }];
  const records = [{ _id: '1', name: 'Alice' }, { _id: '2', name: 'Bob' }];
  function IndexedProbe() {
    current = useListFilters({ moduleName: 'Contacts', records, fields, columns: indexedColumns });
    return null;
  }
  act(() => { ReactDOM.render(<Provider store={store}><IndexedProbe /></Provider>, container); });
  const calls = accessor.mock.calls.length;
  const original = current.data;
  for (const query of ['a', 'al', 'alice']) act(() => { current.setQuery(query); });
  expect(accessor).toHaveBeenCalledTimes(calls);
  expect(current.data.map(record => record._id)).toEqual(['1']);
  const narrowed = current.data;
  act(() => { current.setQuery('alic'); });
  expect(current.data).toBe(narrowed);
  act(() => { current.setQuery(''); });
  expect(current.data).toBe(records);
  expect(original).toBe(records);
});
