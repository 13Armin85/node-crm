import { useCallback } from 'react';
import { useDispatch, useSelector, useStore } from 'react-redux';
import { updateListView } from '../../redux/slices/advanceSearchSlice';

export default function useListSetting(moduleName, name, fallback) {
  const key = 'server:' + moduleName;
  const dispatch = useDispatch(), store = useStore();
  const value = useSelector(state => state.advanceSearchData?.views?.[key]?.[name]) ?? fallback;
  const setValue = useCallback(next => {
    const previous = store.getState().advanceSearchData?.views?.[key]?.[name] ?? fallback;
    dispatch(updateListView({ key, patch: { [name]: typeof next === 'function' ? next(previous) : next } }));
  }, [dispatch, store, key, name, fallback]);
  return [value, setValue];
}
