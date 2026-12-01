export const defaultStages = ['Prospecting', 'Qualification', 'Needs Analysis', 'Value Proposition', 'Identifying Decision Makers', 'Perception Analysis', 'Proposal/Price Quote', 'Negotiation/Review', 'Closed/Won', 'Closed/Lost'];
export const initialSalesStage = definition => {
  const field = definition?.fields.find(field => field.name === 'salesStage');
  const stages = (field?.options || defaultStages).map(stage => typeof stage === 'string' ? stage : stage.value);
  return stages.includes(field?.defaultValue) ? field.defaultValue : stages[0] ?? '';
};
const outcome = value => /(^|[/\s_-])(won|win|sold)$/i.test(String(value || '')) ? 'won' : /(^|[/\s_-])(lost|loss)$/i.test(String(value || '')) ? 'lost' : 'open';
export const stageProbability = (stage, stages = defaultStages) => {
  if (outcome(stage) === 'won') return 100;
  if (outcome(stage) === 'lost') return 0;
  const open = stages.map(item => typeof item === 'string' ? item : item.value).filter(value => outcome(value) === 'open'), index = open.indexOf(stage);
  return index < 0 ? 0 : open.length < 2 ? 10 : Math.round(10 + index * 80 / (open.length - 1));
};
