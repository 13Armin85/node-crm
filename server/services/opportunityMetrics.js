const { fail } = require('./estateValidation');
const defaultStages = ['Prospecting', 'Qualification', 'Needs Analysis', 'Value Proposition', 'Identifying Decision Makers', 'Perception Analysis', 'Proposal/Price Quote', 'Negotiation/Review', 'Closed/Won', 'Closed/Lost'];
const initialSalesStage = definition => {
  const field = definition?.fields.find(field => field.name === 'salesStage');
  const stages = (field?.options || defaultStages).map(stage => typeof stage === 'string' ? stage : stage.value);
  return stages.includes(field?.defaultValue) ? field.defaultValue : stages[0] ?? '';
};
const outcome = value => /(^|[/\s_-])(won|win|sold)$/i.test(String(value || '')) ? 'won' : /(^|[/\s_-])(lost|loss)$/i.test(String(value || '')) ? 'lost' : 'open';
const stageProbability = (stage, stages = defaultStages) => {
  if (outcome(stage) === 'won') return 100;
  if (outcome(stage) === 'lost') return 0;
  const open = stages.map(item => typeof item === 'string' ? item : item.value).filter(value => outcome(value) === 'open');
  const index = open.indexOf(stage);
  return index < 0 ? 0 : open.length < 2 ? 10 : Math.round(10 + index * 80 / (open.length - 1));
};
const inferLeadStage = record => record.leadStage || record.leadData?.leadState || record.leadData?.leadStatus
  || record.convertedLeads?.find(item => item.values?.leadState)?.values?.leadState
  || record.convertedLeads?.find(item => item.values?.leadStatus)?.values?.leadStatus
  || record.contactData?.convertedLeads?.find(item => item.values?.leadState)?.values?.leadState
  || record.contactData?.convertedLeads?.find(item => item.values?.leadStatus)?.values?.leadStatus
  || record.contactData?.state || record.convertedContacts?.find(item=>item.values?.state)?.values?.state || '';
function normalizeOpportunity(body, previous = {}, definition, requireAmounts = false) {
  const result = { ...body };
  delete result.closedAt;
  if (body.listedFor !== undefined) {
    const field = definition?.fields.find(field => field.name === 'listedFor' && field.kind === 'SYSTEM_FIELD');
    if (field) require('./estateValidation').validateValue(field, body.listedFor);
  }
  for (const field of ['opportunityAmount', 'amount', 'commission']) {
    const configured = definition?.fields.find(item => item.name === field && item.kind === 'SYSTEM_FIELD');
    if (definition?._id && (!configured || configured.enabled === false)) { delete result[field]; continue; }
    const value = body[field];
    if (value === undefined || value === null || value === '') {
      if ((definition?._id ? configured?.required && requireAmounts : requireAmounts || value !== undefined)) fail(field, 'required');
    } else {
      const number = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
      if (!Number.isFinite(number) || number < 0) fail(field);
      result[field] = number;
    }
  }
  if (body.currency !== undefined && !['TRY', 'USD', 'EUR', '$'].includes(body.currency)) fail('currency');
  if (body.currency === '$') result.currency = 'USD';
  if (!previous._id && body.currency === undefined) result.currency = 'TRY';
  const stageField = definition?.fields.find(field => field.name === 'salesStage');
  const stages = stageField?.options || defaultStages;
  const stage = body.salesStage ?? previous.salesStage ?? initialSalesStage(definition);
  // Stage names are user-owned. Renaming/removing an option must not block a save.
  if (typeof stage !== 'string' || stage.length > 20000) fail('salesStage');
  result.salesStage = stage;
  result.probability = stageProbability(stage, stages);
  if (body.leadStage && !definition?.fields.find(field=>field.name==='leadStage')?.options?.some(option=>option.value===body.leadStage)) fail('leadStage');
  if (outcome(stage) !== 'open' && (!previous._id || previous.salesStage !== stage)) result.closedAt = new Date();
  else if (outcome(stage) === 'open' && previous.closedAt) result.closedAt = null;
  if (body.leadStage === undefined && !previous._id) result.leadStage = inferLeadStage(body) || 'Open';
  return result;
}
function decorateOpportunity(record, definition) {
  return { ...record, opportunityName: require('./personNames').opportunityFullName(record), leadStage: inferLeadStage(record), probability: stageProbability(record.salesStage, definition?.fields.find(field => field.name === 'salesStage')?.options) };
}
module.exports = { defaultStages, initialSalesStage, outcome, stageProbability, normalizeOpportunity, decorateOpportunity, inferLeadStage };
