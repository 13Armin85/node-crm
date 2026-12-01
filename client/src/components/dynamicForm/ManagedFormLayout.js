import FormFeedback from 'components/dynamicForm/FormFeedback';
import React from 'react';
import { Alert, AlertIcon, Box, FormControl, FormErrorMessage, FormLabel, Grid, GridItem, Select, Text } from '@chakra-ui/react';
import { useFormDefinition, useRequiredFields, useFormDefaults } from 'utils/managedForm';
import { getIn } from 'formik';
import { translate, useLanguage } from 'i18n';
import DynamicFormRenderer, { AsyncRelationSelect, localized, isVisible } from './DynamicFormRenderer';
import { formLabel, formValue } from 'utils/formValue';

// Keep existing widgets and dependent business flows; configure their surrounding fields.
export default function ManagedFormLayout({ moduleName, formik, children, definition: providedDefinition, definitionError, includeCustom = true }) {
  const { language, t } = useLanguage();
  const { definition: loadedDefinition, definitionError: failed } = useFormDefinition(moduleName, providedDefinition === undefined);
  const definition = providedDefinition !== undefined ? providedDefinition : loadedDefinition;
  const fields = definition?.fields || [];
  // Walk each React node once per render, including large nested legacy forms.
  const namesByNode = new WeakMap();
  const findNames = node => {
    if (!React.isValidElement(node)) return [];
    if (namesByNode.has(node.props)) return namesByNode.get(node.props);
    const names = typeof node.props.name === 'string' ? [node.props.name]
      : [...new Set(React.Children.toArray(node.props.children).flatMap(findNames))];
    namesByNode.set(node.props, names);
    return names;
  };
  const fieldsByName = new Map(fields.filter(field => field.kind === 'SYSTEM_FIELD').map(field => [field.name, field]));
  const renderedNames = React.Children.toArray(children).flatMap(findNames);
  useFormDefaults(fields, formik);
  useRequiredFields(fields.filter(field => field.kind === 'SYSTEM_FIELD' && renderedNames.includes(field.name)), formik);
  const controlsByNode = new WeakMap();
  const hasControl = node => {
    if (!React.isValidElement(node)) return false;
    if (controlsByNode.has(node.props)) return controlsByNode.get(node.props);
    const result = node.type === FormControl || React.Children.toArray(node.props.children).some(hasControl);
    controlsByNode.set(node.props, result);
    return result;
  };
  const message = error => ['required', 'invalid', 'relationNotFound', 'duplicate'].includes(error) ? t(`estate.${error}`) : error;

  const optionText = value => {
    if (value == null || typeof value === 'boolean') return '';
    if (Array.isArray(value)) return value.map(optionText).join('');
    if (React.isValidElement(value)) {
      if (value.props.text !== undefined) return formLabel(translate(value.props.text, language));
      return optionText(value.props.children);
    }
    return formLabel(translate(value, language));
  };
  const configure = (node, currentField) => {
    if (!React.isValidElement(node)) return node;
    const type = typeof node.type === 'string' ? node.type : node.type?.displayName || node.type?.name || '';
    // Component identity also works in production, where Chakra display names are removed.
    const select = node.type === Select || type === 'select' || type === 'Select';
    // React components inside a native option can be stringified by the browser.
    if (type === 'option') return React.cloneElement(node, {
      ...(node.props.value !== undefined ? { value: formValue(node.props.value) } : {}),
      children: optionText(node.props.children) || optionText(node.props.label) || formLabel(formValue(node.props.value)),
    });
    const names = findNames(node);
    const name = names.length === 1 ? names[0] : null;
    const field = fieldsByName.get(name);
    const isContainer = node.type === GridItem || node.type === FormControl || /GridItem|FormControl/.test(type);
    if ((definition?.removedFields?.includes(name) || (field && !isVisible(field, formik?.values || {}))) && (isContainer || typeof node.props.name === 'string')) return null;
    if (isContainer && field && !field.external && field.storageType && field.type !== field.storageType) {
      return <GridItem key={node.key || name} className="crm-managed-replacement" data-field-path={name} colSpan={node.props.colSpan} order={field.order}><DynamicFormRenderer definition={{ ...definition, fields: [field] }} formik={formik} /></GridItem>;
    }
    const activeField = isContainer ? field : currentField;
    if (field?.relation && !field.external && select) {
      return <AsyncRelationSelect key={node.key || name} id={node.props.id || `field-${name}`} name={name}
        moduleName={field.relation} value={node.props.value} disabled={node.props.isDisabled || node.props.disabled}
        onBlur={node.props.onBlur || formik.handleBlur}
        onChange={value => node.props.onChange ? node.props.onChange({ target: { name, value } }) : formik.setFieldValue(name, value || null)} />;
    }
    if ((node.type === FormLabel || /FormLabel/.test(type)) && activeField) return React.cloneElement(node, {}, <>{localized(activeField.label, language)}{activeField.required && <Box as="span" color="red.500" ms={1}>*</Box>}</>);
    // The configured field owns one error message below its widget.
    if (activeField && (node.type === FormErrorMessage || ((node.type === Text || type === 'Text') && ['red', 'red.500'].includes(node.props.color)))) return null;
    const patch = {};
    if (field?.readOnly && typeof node.props.name === 'string') patch.isReadOnly = true;
    // A shared grid lets custom, system and relation fields obey the same order,
    // even when the original form placed them in separate visual groups.
    if (node.type === Grid || (isContainer && !field && names.some(name => fields.some(field => field.name === name)))) patch.display = 'contents';
    if (field && typeof node.props.name === 'string') {
      patch.placeholder = localized(field.placeholder, language);
      if (['number', 'currency'].includes(field.type)) { patch.min = field.min; patch.max = field.max; }
    }
    if (/^(Select|Input|Textarea|select|input|textarea)$/.test(type) && node.props.value != null) {
      patch.value = typeof node.props.value === 'object'
        ? (select ? formValue(node.props.value) : formLabel(node.props.value))
        : formValue(node.props.value);
    }
    if (isContainer && field) { patch.order = field.order; patch['data-field-path'] = field.name; }
    if (node.props.children) patch.children = React.Children.map(node.props.children, child => configure(child, activeField));
    if (field && select && field.options && !field.relation) {
      const current = formValue(node.props.value);
      const historical = field.allowUnlistedOptions && current && !field.options.some(option => option.value === current)
        ? [<option key="historical" value={current}>{formLabel(current)}</option>] : [];
      patch.children = [<option key="empty" value="">{t('Select')}</option>, ...historical, ...field.options.map(option => <option key={option.value} value={option.value}>{localized(option.label, language)}</option>)];
    }
    if (isContainer && field && !React.Children.toArray(node.props.children).some(hasControl)) {
      const error = getIn(formik?.errors, name);
      const showError = Boolean(error && (formik?.submitCount > 0 || getIn(formik?.touched, name)));
      const content = <>{patch.children}{field.helpText && <Text fontSize="xs" color="gray.500">{localized(field.helpText, language)}</Text>}<FormErrorMessage>{showError ? localized(field.validationMessage, language) || message(error) : ''}</FormErrorMessage></>;
      if (node.type === FormControl || /FormControl/.test(type)) {
        patch.isInvalid = showError; patch.isRequired = Boolean(field.required); patch.children = content;
      } else patch.children = <FormControl isInvalid={showError} isRequired={Boolean(field.required)}>{content}</FormControl>;
    }
    return React.cloneElement(node, patch);
  };
  return <Grid className="crm-managed-layout" templateColumns="repeat(12, minmax(0, 1fr))" gap={3}><FormFeedback formik={formik} />{(failed || definitionError) && <Alert status="error"><AlertIcon />{t('estate.serverError')}</Alert>}{React.Children.map(children, child => configure(child))}
    {includeCustom && definition && <Box className="crm-managed-fields" mt={4}><DynamicFormRenderer definition={definition} formik={formik} customOnly /></Box>}
    {definition && fields.filter(field => field.kind === 'SYSTEM_FIELD' && !field.external && isVisible(field, formik.values) && !renderedNames.includes(field.name)).map(field =>
      <GridItem key={field.name} colSpan={{ base: 12, md: 6 }} order={field.order}><DynamicFormRenderer definition={{ ...definition, fields: [field] }} formik={formik} /></GridItem>)}
  </Grid>;
}
