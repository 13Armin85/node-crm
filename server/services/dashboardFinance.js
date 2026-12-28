const { Property } = require('../model/schema/property');
const Opportunity = require('../model/schema/opprtunity');
const { readScope } = require('./recordAccess');
const { reportTimeoutMS } = require('../config/runtime');
const { since } = require('./commissionSummary');

const currency = field => ({ $let: { vars: { code: { $toUpper: { $trim: { input: { $ifNull: [field, 'TRY'] } } } } }, in: { $switch: { branches: [
  { case: { $in: ['$$code', ['', 'TRY', 'TL', '₺']] }, then: 'TRY' },
  { case: { $eq: ['$$code', { $literal: '$' }] }, then: 'USD' },
], default: '$$code' } } } });
const amount = input => ({ $max: [0, { $convert: { input: { $replaceAll: { input: { $convert: { input, to: 'string', onError: '', onNull: '' } }, find: ',', replacement: '' } }, to: 'double', onError: 0, onNull: 0 } }] });
const group = { $group: { _id: { bucket: '$bucket', currency: '$currency' }, count: { $sum: 1 }, amount: { $sum: '$amount' } } };

async function dashboardFinance(req) {
  const period = req.query?.period || 'all';
  if (!['all', 'week', 'month', 'half', 'year'].includes(period)) throw Object.assign(new Error('invalid'), { status: 400, code: 'invalid' });
  const now = new Date();
  const dateMatch = period === 'all' ? {} : { $or: [
    { closedAt: { $gte: since(now, period), $lte: now } },
    { closedAt: null, createdDate: { $gte: since(now, period), $lte: now } },
  ] };
  // Closing an opportunity is a sale even when the catalog property is still
  // marked available (or the sale was recorded directly against a customer).
  const sales = await Opportunity.aggregate([
    { $match: readScope(req, req.actor, 'Opportunities', { deleted: false, salesStage: /(^|[/\s_-])(won|win|sold)$/i }) },
    { $project: {
      bucket: 'soldProperties', properties: 1,
      currency: currency('$currency'),
      amount: amount({ $ifNull: [{ $cond: [{ $eq: ['$amount', ''] }, null, '$amount'] }, '$opportunityAmount'] }),
    } },
    { $match: { amount: { $gt: 0 } } },
  ]).option({ maxTimeMS: reportTimeoutMS });
  const coveredProperties = sales.flatMap(sale => sale.properties || []);
  const [properties, income] = await Promise.all([
    Property.aggregate([
      // Only sold properties are reported; the unsold-property value is not shown on the dashboard.
      { $match: readScope(req, req.actor, 'Properties', { deleted: false, _id: { $nin: coveredProperties }, relatedOpportunities: { $nin: sales.map(sale => sale._id) }, $or: [
        { 'sale.status': /^sold$/i },
        { 'sale.status': null, status: /^sold$/i },
      ] }) },
      { $project: {
        bucket: 'soldProperties',
        currency: currency('$price.currency'), amount: amount({ $ifNull: ['$price.amount', '$listingPrice'] }),
      } }, group,
    ]).option({ maxTimeMS: reportTimeoutMS }),
    Opportunity.aggregate([
      { $match: readScope(req, req.actor, 'Opportunities', { deleted: false, ...dateMatch }) },
      { $project: {
        bucket: { $switch: { branches: [
          { case: { $regexMatch: { input: { $ifNull: ['$salesStage', ''] }, regex: /(^|[/\s_-])(won|win|sold)$/i } }, then: 'successfulIncome' },
          { case: { $regexMatch: { input: { $ifNull: ['$salesStage', ''] }, regex: /(^|[/\s_-])(lost|loss)$/i } }, then: 'lostIncome' },
        ], default: null } },
        currency: currency('$currency'),
        amount: amount('$commission'),
      } },
      { $match: { bucket: { $ne: null } } }, group,
    ]).option({ maxTimeMS: reportTimeoutMS }),
  ]);
  const result = Object.fromEntries(['soldProperties', 'successfulIncome', 'lostIncome'].map(key => [key, { count: 0, values: [] }]));
  for (const row of [...properties, ...income]) {
    result[row._id.bucket].count += row.count;
    result[row._id.bucket].values.push({ currency: row._id.currency, amount: Math.round((row.amount + Number.EPSILON) * 100) / 100 });
  }
  for (const sale of sales) {
    const bucket = result.soldProperties;
    bucket.count += 1;
    const existing = bucket.values.find(value => value.currency === sale.currency);
    if (existing) existing.amount += sale.amount;
    else bucket.values.push({ currency: sale.currency, amount: sale.amount });
  }
  for (const bucket of Object.values(result)) {
    bucket.values.sort((a, b) => a.currency.localeCompare(b.currency));
    for (const value of bucket.values) value.amount = Math.round((value.amount + Number.EPSILON) * 100) / 100;
  }
  return result;
}
module.exports = { dashboardFinance };
