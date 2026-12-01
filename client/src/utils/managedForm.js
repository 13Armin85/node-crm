import { useEffect, useRef, useState } from 'react';
import { getIn, setIn } from 'formik';
import { getApi } from 'services/api';
import { formValue } from './formValue';
import { isLeadRelationVisible, normalizeLeadRelations, hasLeadSelection, LEAD_SELECTION_ERROR, prepareLeadDefinition } from './leadRelations';
import { FORM_DEFINITION_CHANGED, FORM_DEFINITION_STORAGE_KEY } from 'services/formDefinitionEvents';
import { isRoomPlanField, roomPlanMatches, isBedroomField, normalizeBedroom } from './roomPlans';

export function useFormDefinition(moduleName, enabled = true) {
  const [definition, setDefinition] = useState(null);
  const [definitionError, setDefinitionError] = useState(false);
  useEffect(() => {
    let active = true, request = 0;
    setDefinition(null);
    setDefinitionError(false);
    if (!moduleName || !enabled) return undefined;
    const load = async () => {
      const current = ++request;
      try {
        const result = await getApi(`api/estate/definitions/${encodeURIComponent(moduleName)}`);
        if (!active || current !== request) return;
        if (result.status === 200) {
          const next = prepareLeadDefinition(result.data);
          setDefinition(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
          setDefinitionError(false);
        }
        else setDefinitionError(true);
      } catch (_) { if (active && current === request) setDefinitionError(true); }
    };
    const changed = event => {
      if (event.detail?.moduleName !== moduleName) return;
      ++request; // Ignore a fetch started before this confirmed save.
      setDefinition(prepareLeadDefinition(event.detail)); setDefinitionError(false);
    };
    const stored = event => {
      if (event.key !== FORM_DEFINITION_STORAGE_KEY) return;
      try { if (JSON.parse(event.newValue)?.moduleName === moduleName) load(); } catch (_) {}
    };
    load();
    window.addEventListener(FORM_DEFINITION_CHANGED, changed);
    window.addEventListener('storage', stored);
    window.addEventListener('focus', load);
    return () => {
      active = false;
      window.removeEventListener(FORM_DEFINITION_CHANGED, changed);
      window.removeEventListener('storage', stored);
      window.removeEventListener('focus', load);
    };
  }, [moduleName, enabled]);
  return { definition, definitionError };
}

export function normalizeFormValues(definition, values) {
  let normalized = { ...values };
  for (const field of definition?.fields || []) {
    const path = field.kind === 'CUSTOM_FIELD' ? `customFields.${field.name}` : field.name;
    const value = getIn(values, path);
    if (value === undefined) continue;
    let next = value;
    if (isBedroomField(field)) next = normalizeBedroom(value);
    else if (field.relation) next = Array.isArray(value)
      ? value.map(formValue).filter(Boolean) : formValue(value) || null;
    else if (field.type === 'multiselect') next = (Array.isArray(value) ? value : value ? [value] : []).map(item => isRoomPlanField(field) ? field.options?.find(option => roomPlanMatches(option.value, item))?.value || item : item);
    else if (isRoomPlanField(field)) next = field.options?.find(option => roomPlanMatches(option.value, value))?.value || value;
    else if (['number', 'currency'].includes(field.type) && value !== '' && value != null) next = Number(value);
    else if (field.type === 'phone' && typeof value === 'number') next = String(value);
    if (next !== value && !(Array.isArray(next) && Array.isArray(value) && next.length === value.length && next.every((item, index) => item === value[index]))) normalized = setIn(normalized, path, next);
  }
  return definition?.moduleName === 'Leads' ? normalizeLeadRelations(normalized) : normalized;
}

// Apply new administrator defaults only to untouched, missing values.
export function useFormDefaults(fields, formik, readOnly = false) {
  const current = useRef(formik); current.current = formik;
  const configured = (fields || []).filter(field => field.enabled !== false && field.defaultValue !== undefined);
  const signature = JSON.stringify(configured.map(field => [field.kind, field.name, field.defaultValue]));
  const setValue = formik?.setFieldValue;
  useEffect(() => {
    if (readOnly || !setValue) return;
    for (const field of JSON.parse(signature)) {
      const [kind, name, value] = field;
      const path = kind === 'CUSTOM_FIELD' ? `customFields.${name}` : name;
      if (getIn(current.current.values, path) === undefined) setValue(path, value, false);
    }
  }, [signature, setValue, readOnly]);
}

// Validate the fields that the configured form actually shows, including custom fields.
export function validateFormValues(definition, values) {
  definition = prepareLeadDefinition(definition);
  const normalized = normalizeFormValues(definition, values);
  let errors = {};
  if (definition?.moduleName === 'Leads' && !hasLeadSelection(normalized)) errors.leadRelations = LEAD_SELECTION_ERROR;
  for (const field of definition?.fields || []) {
    if (field.enabled === false || !Object.entries(field.condition || {}).every(([key, expected]) => (Array.isArray(expected) ? expected.includes(getIn(values, key)) : getIn(values, key) === expected))) continue;
    if (definition?.moduleName === 'Leads' && field.kind !== 'CUSTOM_FIELD' && !isLeadRelationVisible(field.name, normalized)) continue;
    const path = field.kind === 'CUSTOM_FIELD' ? `customFields.${field.name}` : field.name;
    const value = getIn(normalized, path);
    const empty = (field.type === 'checkbox' && value !== true) || value == null || value === '' || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && !value.length);
    if (empty) {
      if (field.required) errors = setIn(errors, path, 'required');
      continue;
    }
    let invalid = false;
    if (isBedroomField(field)) invalid = !['string', 'number'].includes(typeof value);
    else if (field.relation) invalid = (Array.isArray(value) ? value : [value]).some(id => !/^[a-f\d]{24}$/i.test(id));
    else if (['number', 'currency'].includes(field.type)) invalid = !Number.isFinite(value) || (field.min != null && value < field.min) || (field.max != null && value > field.max) || (field.integer && !Number.isInteger(value));
    else if (field.type === 'email') invalid = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    else if (field.type === 'phone') invalid = !/^[+\d\s().-]{3,30}$/.test(value);
    else if (['date', 'datetime'].includes(field.type)) invalid = !Number.isFinite(Date.parse(value));
    else if (['select', 'radio', 'multiselect'].includes(field.type)) invalid = field.allowUnlistedOptions
      ? typeof value !== 'string' || value.length > 20000
      : (Array.isArray(value) ? value : [value]).some(item => !field.options?.some(option => isRoomPlanField(field) ? roomPlanMatches(option.value, item) : option.value === item));
    if (invalid) errors = setIn(errors, path, 'invalid');
  }
  return errors;
}

export const missingRequiredValue = (field, value) => value == null || value === ''
  || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && !value.length)
  || (field.type === 'checkbox' && value !== true);

// Formik runs registered field validators on submit even when the field was never touched.
export function useRequiredFields(fields, formik) {
  const current = useRef(formik);
  current.current = formik;
  const register = formik?.registerField, unregister = formik?.unregisterField;
  const signature = JSON.stringify((fields || []).filter(field => field.enabled !== false && field.required)
    .map(({ name, kind, type, condition }) => ({ name, kind, type, condition })));
  useEffect(() => {
    if (!register || !unregister) return undefined;
    const required = JSON.parse(signature);
    const paths = required.map(field => {
      const path = field.kind === 'CUSTOM_FIELD' ? `customFields.${field.name}` : field.name;
      register(path, { validate: value => {
        const visible = Object.entries(field.condition || {}).every(([key, expected]) =>
          Array.isArray(expected) ? expected.includes(getIn(current.current.values, key)) : getIn(current.current.values, key) === expected);
        return visible && missingRequiredValue(field, value) ? 'required' : undefined;
      } });
      return path;
    });
    return () => paths.forEach(unregister);
  }, [signature, register, unregister]);
}
