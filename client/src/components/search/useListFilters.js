import { useMemo, useCallback, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import reducer, { getSearchData, updateListView } from '../../redux/slices/advanceSearchSlice';
import { listFilterKey, filterListFields, buildListSearchIndex, searchListIndex } from 'utils/listFilters';
const EMPTY = {};
const EMPTY_RECORDS = [];

// Store criteria only. Always derive displayed rows from the latest server data.
// Redux clears these views together with all user data at sign-out.
export default function useListFilters({ moduleName, records, fields, columns }) {
  const dispatch = useDispatch();
  const key = listFilterKey(moduleName);
  const view = useSelector(state => state.advanceSearchData?.views?.[key]) || EMPTY;
  const update = useCallback(patch => dispatch(updateListView({ key, patch })), [dispatch, key]);
  const setQuery = useCallback(query => update({ query }), [update]);
  const apply = useCallback((criteria, tags) => update({ criteria, tags, legacyType: null, query: '' }), [update]);
  const clear = useCallback(() => update({ query: '', criteria: {}, tags: [], legacyType: null }), [update]);
  const criteria = view.criteria || EMPTY;
  const source = records || EMPTY_RECORDS;
  const filtered = useMemo(() => view.legacyType
    ? reducer(undefined, getSearchData({ values: criteria, allData: source, type: view.legacyType })).searchResult || source
    : filterListFields(source, criteria, fields), [source, fields, criteria, view.legacyType]);
  // Normalize records once when data/columns change, then scan plain text while typing.
  const index = useMemo(() => buildListSearchIndex(filtered, columns), [filtered, columns]);
  const matched = useMemo(() => view.query?.trim() ? searchListIndex(index, view.query) : filtered, [filtered, index, view.query]);
  const previous = useRef(matched);
  if (previous.current !== matched && (previous.current.length !== matched.length || matched.some((record, index) => record !== previous.current[index]))) previous.current = matched;
  const data = previous.current;
  return { data, query: view.query || '', setQuery, apply, clear, legacyType: view.legacyType, criteria: view.criteria || EMPTY, tags: view.tags || [],
    active: Boolean(view.query?.trim() || Object.values(view.criteria || {}).some(value => value !== '' && value != null)) };
}
