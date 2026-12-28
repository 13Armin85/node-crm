import { Box, Text, Tooltip } from "@chakra-ui/react";
import { useEffect, useState } from "react";
import { useLanguage } from "i18n";
import { getApi } from "services/api";

let cachedRate = null;
let rateRequest = null;
let cachedAt = 0;
let refreshTimer = null;
const rateSubscribers = new Set();
const RATE_CACHE_MS = 5 * 60 * 1000;

const loadRate = () => {
  if (cachedRate && Date.now() - cachedAt < RATE_CACHE_MS) return Promise.resolve(cachedRate);
  if (!rateRequest) {
    rateRequest = getApi("api/estate/dashboard/exchange-rate")
      .then((result) => {
        if (result?.status !== 200) throw new Error("exchange-rate");
        cachedRate = result.data;
        cachedAt = Date.now();
        for (const subscriber of rateSubscribers) subscriber(cachedRate);
        return cachedRate;
      })
      .finally(() => { rateRequest = null; });
  }
  return rateRequest;
};

const refreshRate = () => {
  if (document.visibilityState === 'hidden' || navigator.onLine === false) return;
  loadRate().catch(() => {});
};
const subscribeRate = subscriber => {
  rateSubscribers.add(subscriber);
  if (rateSubscribers.size === 1) {
    refreshTimer = window.setInterval(refreshRate, 60000);
    window.addEventListener('focus', refreshRate);
    window.addEventListener('online', refreshRate);
    document.addEventListener('visibilitychange', refreshRate);
  }
  return () => {
    rateSubscribers.delete(subscriber);
    if (!rateSubscribers.size) {
      window.clearInterval(refreshTimer);
      refreshTimer = null;
      window.removeEventListener('focus', refreshRate);
      window.removeEventListener('online', refreshRate);
      document.removeEventListener('visibilitychange', refreshRate);
    }
  };
};

const normalizeCurrency = (value) => value === "$" ? "USD" : (value || "TRY").toUpperCase();

const validRate = value => Number.isFinite(Number(value)) && Number(value) > 0;

// Convert each currency bucket before adding it. Never display a partial total.
export function currencyTotals(values, rate) {
  let tryTotal = 0;
  let usdTotal = 0;
  let canShowTry = true;
  let canShowUsd = true;
  for (const value of values) {
    const amount = Number(value.amount);
    const currency = normalizeCurrency(value.currency);
    if (!Number.isFinite(amount) || !['TRY', 'USD', 'EUR'].includes(currency)) return { tryAmount: null, usdAmount: null };
    const tryAmount = currency === 'TRY' ? amount
      : validRate(currency === 'USD' ? rate?.tryPerUsd : rate?.tryPerEur)
        ? amount * Number(currency === 'USD' ? rate.tryPerUsd : rate.tryPerEur) : null;
    const usdAmount = currency === 'USD' ? amount
      : tryAmount != null && validRate(rate?.tryPerUsd) ? tryAmount / Number(rate.tryPerUsd) : null;
    if (tryAmount == null) canShowTry = false;
    else tryTotal += tryAmount;
    if (usdAmount == null) canShowUsd = false;
    else usdTotal += usdAmount;
  }
  return {
    tryAmount: canShowTry ? tryTotal : null,
    usdAmount: canShowUsd && (values.length || validRate(rate?.tryPerUsd)) ? usdTotal : null,
  };
}

export function useCurrencyRate() {
  const [rate, setRate] = useState(cachedRate);
  const [rateLoading, setRateLoading] = useState(!cachedRate);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeRate(value => { if (active) { setRate(value); setRateLoading(false); } });
    loadRate().then((value) => { if (active) setRate(value); }).catch(() => {})
      .finally(() => { if (active) setRateLoading(false); });
    return () => { active = false; unsubscribe(); };
  }, []);
  return { rate, rateLoading };
}

export default function CurrencyAmount({ amount = 0, currency = "TRY", values, compact = false, showBreakdown = false, ...boxProps }) {
  const { language, t } = useLanguage();
  const normalized = normalizeCurrency(currency);
  const { rate, rateLoading } = useCurrencyRate();

  const locale = language === "fa" ? "fa-IR" : language === "tr" ? "tr-TR" : "en-US";
  const number = Number(amount) || 0;
  const format = (value, code) => new Intl.NumberFormat(locale, {
    style: "currency",
    currency: code,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
  const withBreakdown = content => {
    if (!showBreakdown || values === undefined) return content;
    const originals = new Map([['TRY', 0], ['USD', 0]]);
    for (const value of values) {
      const code = normalizeCurrency(value.currency);
      originals.set(code, (originals.get(code) || 0) + Number(value.amount));
    }
    return <Box className="crm-currency-breakdown" {...boxProps}>
      <Text fontSize="xs" color="var(--crm-muted)">{t('finance.originalAmounts')}</Text>
      {[...originals].map(([code, original]) => {
        const totals = currencyTotals([{ currency: code, amount: original }], rate);
        const opposite = code === 'TRY' ? totals.usdAmount : totals.tryAmount;
        return <Box key={code} data-original-currency={code} mt={2}>
          <Text fontSize="sm" fontWeight="600" data-no-translate>{code} · {format(original, code)}</Text>
          <Text fontSize="xs" color="var(--crm-muted)">{t('finance.equivalent')}: <Box as="span" data-no-translate>{opposite == null ? t(rateLoading ? 'estate.loading' : 'Exchange rate unavailable') : format(opposite, code === 'TRY' ? 'USD' : 'TRY')}</Box></Text>
        </Box>;
      })}
      <Text fontSize="xs" color="var(--crm-muted)" mt={3} mb={1}>{t('finance.convertedTotal')}</Text>
      {content}
    </Box>;
  };

  let tryAmount = normalized === "TRY"
    ? number
    : normalized === "USD" && rate?.tryPerUsd
      ? number * Number(rate.tryPerUsd)
      : normalized === "EUR" && rate?.tryPerEur
        ? number * Number(rate.tryPerEur)
        : null;
  let usdAmount = normalized === "USD"
    ? number
    : tryAmount != null && rate?.tryPerUsd
      ? tryAmount / Number(rate.tryPerUsd)
      : null;
  if (values !== undefined) ({ tryAmount, usdAmount } = currencyTotals(values, rate));
  const exactRate = Number(rate?.tryPerUsd);
  const rateLabel = Number.isFinite(exactRate)
    ? `1 USD = ${exactRate.toLocaleString(locale, { minimumFractionDigits: 4, maximumFractionDigits: 6 })} TRY`
    : t("Exchange rate unavailable");
  const rateMeta = ["TCMB", rate?.sourceDate, rate?.sourceHour].filter(Boolean).join(" · ");

  if (values !== undefined && tryAmount == null && usdAmount == null) {
    return withBreakdown(<Text as="span" role="status" {...boxProps}>{t(rateLoading ? 'estate.loading' : 'Exchange rate unavailable')}</Text>);
  }

  if (tryAmount == null && usdAmount == null) {
    return <Text as="span" data-no-translate {...boxProps}>{format(number, normalized)}</Text>;
  }

  return withBreakdown(
    <Tooltip label={`${rateLabel}${rateMeta ? ` · ${rateMeta}` : ""}`} hasArrow placement="top">
      <Box
        as="span"
        className={`crm-currency${compact ? " crm-currency--compact" : ""}`}
        {...boxProps}
        data-no-translate
      >
        {normalized === "EUR" && tryAmount == null && (
          <Text as="span" className="crm-currency__primary">{format(number, "EUR")}</Text>
        )}
        {tryAmount != null && (
          <Text as="span" className="crm-currency__primary">{format(tryAmount, "TRY")}</Text>
        )}
        {usdAmount != null && (
          <Text as="span" className="crm-currency__usd">
            <Box as="span" className="crm-currency__usd-label">USD</Box>
            {format(usdAmount, "USD")}
          </Text>
        )}
        {(!compact || showBreakdown) && Number.isFinite(exactRate) && (
          <Text as="span" className="crm-currency__rate">{rateLabel}</Text>
        )}
      </Box>
    </Tooltip>
  );
}
