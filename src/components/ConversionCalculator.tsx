import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDownUp, ArrowRight, Info, RefreshCw } from 'lucide-react';
import {
  FUNDING_METHODS,
  getAllCurrencies,
  getCurrency,
  type DeliveryMethodCode,
  type FundingMethodCode,
} from '../config/platform';
import { apiRequest } from '../lib/api';
import { fromMinorUnits } from '../lib/money';
import type { ExchangeRateRecord, FeeBreakdown, TransferQuote } from '../shared/types';

interface ConversionCalculatorProps {
  onStartTransfer?: (quote: TransferQuote) => void;
  compact?: boolean;
  initialSendCurrency?: string;
  initialReceiveCurrency?: string;
}

export function ConversionCalculator({
  onStartTransfer,
  compact = false,
  initialSendCurrency = 'USD',
  initialReceiveCurrency = 'EUR',
}: ConversionCalculatorProps) {
  const currencies = getAllCurrencies();
  const sendableCurrencies = currencies;
  const receivableCurrencies = currencies.filter((c) => c.supportsReceive);

  const [sendCurrency, setSendCurrency] = useState(initialSendCurrency);
  const [receiveCurrency, setReceiveCurrency] = useState(initialReceiveCurrency);
  const [amountInput, setAmountInput] = useState('1000.00');
  const [direction, setDirection] = useState<'send' | 'receive'>('send');
  const [fundingMethod, setFundingMethod] = useState<FundingMethodCode>('bank_transfer');
  const [deliveryMethod] = useState<DeliveryMethodCode>('bank_deposit');

  const [quote, setQuote] = useState<TransferQuote | null>(null);
  const [rateInfo, setRateInfo] = useState<ExchangeRateRecord | null>(null);
  const [comparisons, setComparisons] = useState<FeeBreakdown[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchQuote = useCallback(async () => {
    const trimmed = amountInput.trim();
    if (!trimmed || Number.isNaN(Number(trimmed)) || Number(trimmed) <= 0) {
      setError('Enter a positive transfer amount');
      return;
    }
    if (sendCurrency === receiveCurrency) {
      setError('Sending and receiving currencies must be different');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{
        quote: TransferQuote;
        rate: ExchangeRateRecord;
        comparisons: FeeBreakdown[];
      }>('/api/quotes', {
        method: 'POST',
        body: JSON.stringify({
          sendCurrency,
          receiveCurrency,
          amount: trimmed,
          direction,
          fundingMethod,
          deliveryMethod,
        }),
      });
      setQuote(res.quote);
      setRateInfo(res.rate);
      setComparisons(res.comparisons);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch quote');
    } finally {
      setLoading(false);
    }
  }, [amountInput, deliveryMethod, direction, fundingMethod, receiveCurrency, sendCurrency]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchQuote();
    }, 220);
    return () => clearTimeout(timer);
  }, [fetchQuote]);

  const normalizeAmountForCurrency = (currencyCode: string, currentAmount: string, isSendDirection: boolean) => {
    const def = getCurrency(currencyCode);
    if (!def) return;
    const numeric = Number(currentAmount.trim());
    if (!Number.isFinite(numeric) || numeric <= 0) return;

    let next = currentAmount.trim();
    if (def.decimals === 0 && next.includes('.')) {
      next = String(Math.round(numeric));
    }
    if (isSendDirection && Number(next) < Number(def.minSendUnits)) {
      const bumped = Math.ceil((Number(def.minSendUnits) * 2) / 10) * 10;
      next = def.decimals === 0 ? String(bumped) : bumped.toFixed(def.decimals);
    }
    if (next !== currentAmount) {
      setAmountInput(next);
    }
  };

  const handleSendCurrencyChange = (nextCode: string) => {
    setSendCurrency(nextCode);
    if (direction === 'send') {
      normalizeAmountForCurrency(nextCode, amountInput, true);
    }
  };

  const handleReceiveCurrencyChange = (nextCode: string) => {
    setReceiveCurrency(nextCode);
    if (direction === 'receive') {
      normalizeAmountForCurrency(nextCode, amountInput, false);
    }
  };

  const handleSwap = () => {
    const nextSend = receiveCurrency;
    const nextReceive = sendCurrency;
    setSendCurrency(nextSend);
    setReceiveCurrency(nextReceive);
    normalizeAmountForCurrency(
      direction === 'send' ? nextSend : nextReceive,
      amountInput,
      direction === 'send'
    );
  };

  const breakdown = quote?.breakdown;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Transfer &amp; fee calculator</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {rateInfo?.isSimulated
              ? 'Simulated demo exchange rates · Indicative breakdown'
              : `${rateInfo?.providerLabel || 'Server quote engine'} · Indicative breakdown`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchQuote()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-md border border-slate-200 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          aria-label="Refresh exchange rate quote"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Direction toggle */}
      <div className="mt-4 flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
        <button
          type="button"
          onClick={() => setDirection('send')}
          className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            direction === 'send'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          You send exact amount
        </button>
        <button
          type="button"
          onClick={() => setDirection('receive')}
          className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            direction === 'receive'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Recipient gets exact amount
        </button>
      </div>

      <div className="mt-4 space-y-3">
        {/* Input Row */}
        <div>
          <label htmlFor="calc-amount" className="block text-xs font-medium text-slate-600 mb-1.5">
            {direction === 'send' ? 'You send' : 'Recipient receives'}
          </label>
          <div className="flex items-stretch border border-slate-300 rounded-lg overflow-hidden focus-within:border-teal-700 focus-within:ring-1 focus-within:ring-teal-700">
            <input
              id="calc-amount"
              type="text"
              inputMode="decimal"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="flex-1 min-w-0 px-3.5 py-2.5 text-lg font-mono tabular-nums font-semibold text-slate-900 bg-white focus:outline-none"
              placeholder="1000.00"
            />
            <select
              aria-label={direction === 'send' ? 'Sending currency' : 'Receiving currency'}
              value={direction === 'send' ? sendCurrency : receiveCurrency}
              onChange={(e) =>
                direction === 'send'
                  ? handleSendCurrencyChange(e.target.value)
                  : handleReceiveCurrencyChange(e.target.value)
              }
              className="px-3 py-2.5 bg-slate-50 border-l border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none"
            >
              {(direction === 'send' ? sendableCurrencies : receivableCurrencies).map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Swap & Target Row */}
        <div className="flex items-center justify-between gap-3">
          <div className="h-px bg-slate-200 flex-1" />
          <button
            type="button"
            onClick={handleSwap}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-teal-700 px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            title="Swap currencies"
          >
            <ArrowDownUp className="h-3.5 w-3.5" />
            <span>Swap</span>
          </button>
          <div className="h-px bg-slate-200 flex-1" />
        </div>

        {/* Computed Output Row */}
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1.5">
            {direction === 'send' ? 'Recipient receives (estimated)' : 'Total amount you pay'}
          </label>
          <div className="flex items-stretch border border-slate-200 bg-slate-50 rounded-lg overflow-hidden">
            <div className="flex-1 min-w-0 px-3.5 py-2.5 text-lg font-mono tabular-nums font-semibold text-slate-900 truncate">
              {loading
                ? 'Calculating...'
                : breakdown
                  ? direction === 'send'
                    ? breakdown.receiveAmountFormatted
                    : breakdown.totalPayableFormatted
                  : '—'}
            </div>
            <select
              aria-label={direction === 'send' ? 'Receiving currency' : 'Sending currency'}
              value={direction === 'send' ? receiveCurrency : sendCurrency}
              onChange={(e) =>
                direction === 'send'
                  ? handleReceiveCurrencyChange(e.target.value)
                  : handleSendCurrencyChange(e.target.value)
              }
              className="px-3 py-2.5 bg-white border-l border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none"
            >
              {(direction === 'send' ? receivableCurrencies : sendableCurrencies).map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Funding Method Selector */}
        <div>
          <label htmlFor="calc-funding" className="block text-xs font-medium text-slate-600 mb-1.5">
            Funding method
          </label>
          <select
            id="calc-funding"
            value={fundingMethod}
            onChange={(e) => setFundingMethod(e.target.value as FundingMethodCode)}
            className="w-full px-3 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
          >
            {Object.values(FUNDING_METHODS).map((m) => (
              <option key={m.code} value={m.code}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div role="alert" className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Transparent Fee & Rate Breakdown */}
      {breakdown && !error && (
        <dl className="mt-5 pt-4 border-t border-slate-200 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-4">
            <dt className="text-slate-600">Exchange rate ({sendCurrency} → {receiveCurrency})</dt>
            <dd className="font-mono tabular-nums font-semibold text-slate-900">
              1 {sendCurrency} = {breakdown.exchangeRate} {receiveCurrency}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4">
            <dt className="text-slate-600">Transfer fee</dt>
            <dd className="font-mono tabular-nums text-slate-900">
              {fromMinorUnits(breakdown.transferFeeMinor, sendCurrency)} {sendCurrency}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4">
            <dt className="text-slate-600">Funding method fee ({FUNDING_METHODS[fundingMethod].code.replace('_', ' ')})</dt>
            <dd className="font-mono tabular-nums text-slate-900">
              {fromMinorUnits(breakdown.fundingMethodFeeMinor, sendCurrency)} {sendCurrency}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 pt-2 border-t border-slate-100 font-semibold text-slate-900">
            <dt>Total fees included</dt>
            <dd className="font-mono tabular-nums">{breakdown.totalFeeFormatted}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 text-slate-600">
            <dt>Estimated arrival (simulated rail)</dt>
            <dd className="font-medium text-slate-900">{breakdown.estimatedArrival}</dd>
          </div>
        </dl>
      )}

      {/* Funding Method Fee Comparison Table */}
      {!compact && comparisons.length > 0 && !error && (
        <div className="mt-5 pt-4 border-t border-slate-200">
          <h3 className="text-xs font-semibold text-slate-900 mb-2">Compare funding options</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="text-slate-500 border-b border-slate-200">
                  <th className="py-1.5 font-medium">Method</th>
                  <th className="py-1.5 font-medium text-right">Total fee</th>
                  <th className="py-1.5 font-medium text-right">Recipient gets</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {comparisons.map((c) => (
                  <tr
                    key={c.fundingMethod}
                    onClick={() => setFundingMethod(c.fundingMethod)}
                    className={`cursor-pointer transition-colors ${
                      c.fundingMethod === fundingMethod ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2 pr-2 font-medium text-slate-800">
                      {FUNDING_METHODS[c.fundingMethod].label.split(' (')[0]}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700">
                      {c.totalFeeFormatted}
                    </td>
                    <td className="py-2 pl-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {c.receiveAmountFormatted}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Demo disclosure + Primary CTA */}
      <div className="mt-5 pt-4 border-t border-slate-200 flex flex-col gap-3">
        <p className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-500">
          <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-slate-400" />
          <span>
            {rateInfo?.isSimulated
              ? 'Rates shown are simulated demonstration values. No live funds are moved in demo mode.'
              : 'Indicative reference rate shown; executable transfer quotes lock for 15 minutes.'}
          </span>
        </p>
        {onStartTransfer && quote && !error && (
          <button
            type="button"
            onClick={() => onStartTransfer(quote)}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <span>Continue with this simulated transfer</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
