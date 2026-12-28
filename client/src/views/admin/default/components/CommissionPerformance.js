import React, { useState } from 'react';
import { Alert, AlertIcon, Box, Button, Flex, Heading, Icon, Link, Select, SimpleGrid, Skeleton, Spinner, Table, Tbody, Td, Text, Th, Thead, Tooltip, Tr } from '@chakra-ui/react';
import { FiArrowDownRight, FiArrowUpRight, FiBarChart2, FiChevronDown, FiInfo, FiTrendingUp, FiUsers } from 'react-icons/fi';
import { Link as RouterLink } from 'react-router-dom';
import Card from 'components/card/Card';
import { currencyTotals, useCurrencyRate } from 'components/CurrencyAmount';
import useLiveDashboardQuery from 'services/useLiveDashboardQuery';
import { useLanguage } from 'i18n';

const metrics = [
  { key: 'soldProperties', tone: 'sales', icon: FiBarChart2 },
  { key: 'successfulIncome', tone: 'income', icon: FiArrowUpRight },
  { key: 'lostIncome', tone: 'lost', icon: FiArrowDownRight },
];
const currencyCode = value => value === '$' ? 'USD' : (value || 'TRY').toUpperCase();
const originals = values => values.reduce((result, value) => {
  const code = currencyCode(value.currency);
  result[code] = (result[code] || 0) + Number(value.amount);
  return result;
}, { TRY: 0, USD: 0 });
const totalIn = (values, rate, currency) => {
  const totals = currencyTotals(values, rate);
  return currency === 'USD' ? totals.usdAmount : totals.tryAmount;
};

function FinanceMetric({ metric, values, rate, displayCurrency, format }) {
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(false);
  const opposite = displayCurrency === 'TRY' ? 'USD' : 'TRY';
  const amounts = originals(values);
  return <Box className={`crm-finance-metric crm-finance-metric--${metric.tone}`} data-finance-bucket={metric.key}>
    <Flex className="crm-finance-metric__heading" align="center" gap={2.5}>
      <Box className="crm-finance-metric__icon"><Icon as={metric.icon} /></Box>
      <Text as="h3">{t('finance.' + metric.key)}</Text>
    </Flex>
    <Box className="crm-finance-metric__total" data-total-currency={displayCurrency} data-no-translate dir="ltr">
      <span>{format(totalIn(values, rate, displayCurrency))}</span><small>{displayCurrency}</small>
    </Box>
    <Text className="crm-finance-metric__equivalent" data-equivalent-currency={opposite} data-no-translate dir="ltr">
      {'\u2248'} {format(totalIn(values, rate, opposite))} <span>{opposite}</span>
    </Text>
    <Box className="crm-finance-metric__split">
      <Text className="crm-finance-metric__split-label">{t('finance.currencySplit')}</Text>
      <Flex gap={2} wrap="wrap">
        {Object.entries(amounts).map(([code, amount]) => <Box key={code} className="crm-finance-original" data-original-currency={code} data-no-translate dir="ltr">
          <span>{code}</span><strong>{format(amount)}</strong>
        </Box>)}
      </Flex>
    </Box>
    <Button className="crm-finance-details-toggle" variant="unstyled" aria-expanded={expanded} aria-controls={`finance-details-${metric.key}`} onClick={() => setExpanded(value => !value)}>
      {t('finance.exchangeDetails')}<Icon as={FiChevronDown} transform={expanded ? 'rotate(180deg)' : undefined} />
    </Button>
    {expanded && <Box id={`finance-details-${metric.key}`} className="crm-finance-conversions">
      {Object.entries(amounts).map(([code, amount]) => {
        const target = code === 'TRY' ? 'USD' : 'TRY';
        const converted = totalIn([{ currency: code, amount }], rate, target);
        return <Flex key={code} justify="space-between" gap={2} wrap="wrap" data-no-translate dir="ltr">
          <span>{format(amount)} {code}</span><span>{'\u2248'} {format(converted)} {target}</span>
        </Flex>;
      })}
    </Box>}
  </Box>;
}

export default function CommissionPerformance({ onData }) {
  const { t, language } = useLanguage();
  const [period, setPeriod] = useState('all'), [teamMonths, setTeamMonths] = useState('3'), [currency, setCurrency] = useState('TRY');
  const [displayCurrency, setDisplayCurrency] = useState('TRY');
  const { data: finance, busy: financeBusy, error: financeError, updatedAt } = useLiveDashboardQuery('api/estate/dashboard/finance' + (period === 'all' ? '' : '?period=' + period));
  const { data, busy, error } = useLiveDashboardQuery(`api/estate/dashboard/sales-summary?period=year&teamMonths=${teamMonths}&currency=${currency}`, onData);
  const { rate, rateLoading } = useCurrencyRate();
  const locale = { fa: 'fa-IR', tr: 'tr-TR' }[language] || 'en-US';
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const format = value => value == null || !Number.isFinite(value) ? '\u2014' : number.format(value);
  const rankingAmount = values => values?.length ? format(values.filter(value => currencyCode(value.currency) === currency).reduce((sum, value) => sum + Number(value.amount), 0)) : '\u2014';
  return <Card as="section" dir={language === 'fa' ? 'rtl' : 'ltr'} aria-labelledby="finance-overview-title" className="crm-dashboard-panel crm-sales-performance crm-finance-overview" mb="12px">
    <Flex className="crm-finance-header" align="center" justify="space-between" gap={4} wrap="wrap">
      <Flex align="center" gap={3} minW={0}>
        <Box className="crm-finance-header__icon"><FiTrendingUp /></Box>
        <Box><Heading id="finance-overview-title" size="sm">{t('finance.overview')}</Heading><Text className="crm-finance-subtitle">{t('finance.overviewHint')}{updatedAt && <Box as="span" ms={2} className="crm-finance-freshness" data-stale={financeError || undefined} title={new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(updatedAt)}>{t(financeError ? 'finance.refreshFailed' : 'finance.autoRefresh')}</Box>}</Text></Box>
      </Flex>
      <Flex className="crm-finance-controls" align="center" gap={3} wrap="wrap">
        <Flex className="crm-finance-currency-switch" role="group" aria-label={t('finance.displayCurrency')} dir="ltr">
          {['TRY', 'USD'].map(code => <Button key={code} variant="unstyled" aria-pressed={displayCurrency === code} onClick={() => setDisplayCurrency(code)}>{code}</Button>)}
        </Flex>
        <Select className="crm-finance-select" width="auto" size="sm" aria-label={t('finance.incomePeriod')} value={period} onChange={event => setPeriod(event.target.value)}>
          {['all', 'week', 'month', 'half', 'year'].map(key => <option key={key} value={key}>{t('finance.period.' + key)}</option>)}
        </Select>
      </Flex>
    </Flex>
    {financeError && <Alert status={finance ? 'warning' : 'error'}><AlertIcon />{t(finance ? 'finance.refreshFailedHint' : 'estate.serverError')}</Alert>}
    <SimpleGrid className="crm-finance-metrics" columns={{ base: 1, md: 3 }} spacing={3}>
      {financeBusy ? metrics.map(metric => <Box key={metric.key} className="crm-finance-metric" aria-busy="true"><Skeleton h="20px" w="65%" /><Skeleton h="36px" mt={5} /><Skeleton h="16px" mt={3} w="45%" /><Skeleton h="40px" mt={5} /></Box>)
        : finance && metrics.map(metric => <FinanceMetric key={metric.key} metric={metric} values={finance[metric.key]?.values || []} rate={rate} displayCurrency={displayCurrency} format={format} />)}
    </SimpleGrid>
    <Flex className="crm-finance-note" justify="space-between" align="center" gap={2} wrap="wrap">
      <Tooltip label={t('finance.commissionBasis')} hasArrow><Flex as="span" align="center" gap={1.5} tabIndex={0}><FiInfo /><span>{t('finance.incomeBasisShort')}</span></Flex></Tooltip>
      {Number(rate?.tryPerUsd) > 0 ? <Tooltip label={['TCMB', rate.sourceDate, rate.sourceHour].filter(Boolean).join(' · ')} hasArrow>
        <Text as="span" className="crm-finance-rate" tabIndex={0} data-no-translate dir="ltr">1 USD = {new Intl.NumberFormat(locale, { minimumFractionDigits: 4, maximumFractionDigits: 6 }).format(Number(rate.tryPerUsd))} TRY <span>· TCMB</span></Text>
      </Tooltip> : <Text as="span" role="status">{t(rateLoading ? 'estate.loading' : 'Exchange rate unavailable')}</Text>}
    </Flex>
    <Box className="crm-finance-ranking">
      <Flex className="crm-finance-ranking__header" justify="space-between" gap={3} wrap="wrap" align="center">
        <Flex align="center" gap={2}><Icon as={FiUsers} /><Heading size="sm">{t('finance.salesRanking')}</Heading></Flex>
        <Flex className="crm-finance-ranking__filters" gap={2}>
          <Select className="crm-finance-select" width="auto" size="sm" aria-label={t('Currency')} value={currency} onChange={event => setCurrency(event.target.value)}>{['TRY', 'USD', 'EUR'].map(code => <option key={code}>{code}</option>)}</Select>
          <Select className="crm-finance-select" width="auto" size="sm" aria-label={t('finance.teamPeriod')} value={teamMonths} onChange={event => setTeamMonths(event.target.value)}>{['3', '6', '12'].map(months => <option key={months} value={months}>{t('finance.months.' + months)}</option>)}</Select>
        </Flex>
      </Flex>
      {error && <Alert status={data ? 'warning' : 'error'}><AlertIcon />{t(data ? 'finance.refreshFailedHint' : 'estate.serverError')}</Alert>}
      {busy ? <Flex justify="center" py={6}><Spinner size="sm" /></Flex> : data && <Box className="crm-team-sales-table">
        {data?.bySeller?.length ? <Table size="sm" className="crm-finance-ranking-table" role="table">
          <Thead><Tr>{['finance.rank', 'dashboard.teamMember', 'dashboard.soldCount', 'finance.salesValue', 'finance.commission'].map((label, index) => <Th key={label}>{t(label)}{index > 2 && <span className="crm-finance-column-currency" data-no-translate>{currency}</span>}</Th>)}</Tr></Thead>
          <Tbody>{data.bySeller.map(person => <Tr key={person.userId} role="row">
            <Td className="crm-finance-rank"><span data-first={person.rank === 1}>{number.format(person.rank)}</span></Td>
            <Td className="crm-finance-person"><Flex align="center" gap={2.5}><span className="crm-finance-avatar" aria-hidden="true" data-no-translate>{(person.name || '?').trim().slice(0, 1)}</span><Link as={RouterLink} to={'/userView/' + person.userId}>{person.name || t('Record unavailable')}</Link></Flex></Td>
            <Td className="crm-finance-deals"><span>{number.format(person.soldCount)} <small>{t('finance.deals')}</small></span></Td>
            <Td className="crm-finance-sales" data-label={t('finance.salesValue')} data-currency={currency}><span data-no-translate dir="ltr">{rankingAmount(person.salesValues)}</span></Td>
            <Td className="crm-finance-commission" data-label={t('finance.commission')} data-currency={currency}><span data-no-translate dir="ltr">{rankingAmount(person.values)}</span></Td>
          </Tr>)}</Tbody>
        </Table> : <Box className="crm-finance-empty"><FiUsers /><Text>{t('dashboard.noSales')}</Text></Box>}
      </Box>}
    </Box>
  </Card>;
}
