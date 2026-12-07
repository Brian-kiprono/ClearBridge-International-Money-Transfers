import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Lock,
  Plus,
  ShieldAlert,
} from 'lucide-react';
import {
  COUNTRY_RECIPIENT_PROFILES,
  FUNDING_METHODS,
  getAllCurrencies,
  getCountryRecipientProfile,
  getCurrency,
  getRecipientCountryOptions,
  type DeliveryMethodCode,
  type FundingMethodCode,
} from '../config/platform';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import type { Recipient, TransferQuote, TransferRecord } from '../shared/types';

export function SendTransferPage() {
  const { navigate } = useAuth();
  const urlParams = new URLSearchParams(window.location.search);

  const currencies = getAllCurrencies();
  const sendable = currencies.filter((c) => c.supportsSend);
  const receivable = currencies.filter((c) => c.supportsReceive);

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [sendCurrency, setSendCurrency] = useState(urlParams.get('send') || 'USD');
  const [receiveCurrency, setReceiveCurrency] = useState(urlParams.get('receive') || 'EUR');
  const [amountInput, setAmountInput] = useState(urlParams.get('amount') || '500.00');
  const [direction, setDirection] = useState<'send' | 'receive'>('send');
  const [fundingMethod, setFundingMethod] = useState<FundingMethodCode>(
    (urlParams.get('funding') as FundingMethodCode) || 'bank_transfer'
  );
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethodCode>('bank_deposit');

  const [quote, setQuote] = useState<TransferQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [selectedRecipientId, setSelectedRecipientId] = useState<string>('');
  const [showAddRecipient, setShowAddRecipient] = useState(false);

  // Inline new recipient state
  const matchingCountries = Object.values(COUNTRY_RECIPIENT_PROFILES).filter(
    (p) => p.defaultCurrency === receiveCurrency
  );
  const defaultCountry = matchingCountries[0]?.countryCode || getCurrency(receiveCurrency)?.countryCode || 'DE';
  const [newRecCountry, setNewRecCountry] = useState(defaultCountry);
  const [newRecName, setNewRecName] = useState('');
  const [newRecBankName, setNewRecBankName] = useState('');
  const [newRecAccount, setNewRecAccount] = useState('');
  const [newRecRouting, setNewRecRouting] = useState('');
  const [newRecIban, setNewRecIban] = useState('');
  const [newRecSwiftBic, setNewRecSwiftBic] = useState('');
  const [newRecMobile, setNewRecMobile] = useState('');

  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    const matched = Object.values(COUNTRY_RECIPIENT_PROFILES).find(
      (p) => p.defaultCurrency === receiveCurrency
    );
    const inferredCountry = matched?.countryCode || getCurrency(receiveCurrency)?.countryCode || 'US';
    setNewRecCountry(inferredCountry);
    const prof = getCountryRecipientProfile(inferredCountry);
    setDeliveryMethod(prof.deliveryMethods[0] || 'bank_deposit');
  }, [receiveCurrency]);

  const loadRecipients = useCallback(async () => {
    try {
      const res = await apiRequest<{ recipients: Recipient[] }>(
        `/api/recipients?currency=${encodeURIComponent(receiveCurrency)}`
      );
      setRecipients(res.recipients);
      if (res.recipients.length > 0 && !res.recipients.some((r) => r.id === selectedRecipientId)) {
        setSelectedRecipientId(res.recipients[0].id);
      } else if (res.recipients.length === 0) {
        setSelectedRecipientId('');
      }
    } catch {
      setRecipients([]);
    }
  }, [receiveCurrency, selectedRecipientId]);

  useEffect(() => {
    void loadRecipients();
  }, [loadRecipients]);

  const refreshQuote = useCallback(async () => {
    setQuoteLoading(true);
    setQuoteError(null);
    try {
      const res = await apiRequest<{ quote: TransferQuote }>('/api/quotes', {
        method: 'POST',
        body: JSON.stringify({
          sendCurrency,
          receiveCurrency,
          amount: amountInput.trim(),
          direction,
          fundingMethod,
          deliveryMethod,
        }),
      });
      setQuote(res.quote);
    } catch (err) {
      setQuoteError(err instanceof Error ? err.message : 'Unable to lock transfer quote');
      setQuote(null);
    } finally {
      setQuoteLoading(false);
    }
  }, [amountInput, deliveryMethod, direction, fundingMethod, receiveCurrency, sendCurrency]);

  useEffect(() => {
    const t = setTimeout(() => {
      void refreshQuote();
    }, 200);
    return () => clearTimeout(t);
  }, [refreshQuote]);

  const handleCreateRecipientInline = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    try {
      const res = await apiRequest<{ recipient: Recipient }>('/api/recipients', {
        method: 'POST',
        body: JSON.stringify({
          fullName: newRecName,
          countryCode: newRecCountry,
          currency: receiveCurrency,
          deliveryMethod,
          bankName: newRecBankName || null,
          accountNumber: newRecAccount || null,
          routingCode: newRecRouting || null,
          iban: newRecIban || null,
          swiftBic: newRecSwiftBic || null,
          mobileNumber: newRecMobile || null,
        }),
      });
      setRecipients((prev) => [res.recipient, ...prev]);
      setSelectedRecipientId(res.recipient.id);
      setShowAddRecipient(false);
      setNewRecName('');
      setNewRecAccount('');
      setNewRecIban('');
      setNewRecSwiftBic('');
      setNewRecMobile('');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to save recipient');
    }
  };

  const handleConfirmTransfer = async () => {
    if (!quote || !selectedRecipientId) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await apiRequest<{ transfer: TransferRecord }>('/api/transfers', {
        method: 'POST',
        body: JSON.stringify({
          quoteId: quote.id,
          recipientId: selectedRecipientId,
          fundingMethod,
          idempotencyKey,
          paymentToken: `demo_tok_${idempotencyKey.slice(0, 8)}`,
        }),
      });
      navigate(`/app/transfers/${res.transfer.id}`);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to submit transfer');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedRecipient = recipients.find((r) => r.id === selectedRecipientId);
  const countryProfile = getCountryRecipientProfile(newRecCountry);
  const countryOptions = getRecipientCountryOptions();

  const steps = [
    { num: 1, label: 'Corridor' },
    { num: 2, label: 'Amount' },
    { num: 3, label: 'Recipient' },
    { num: 4, label: 'Funding' },
    { num: 5, label: 'Review' },
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
          Send international transfer (Simulated)
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Idempotency key locked for this flow: <span className="font-mono">{idempotencyKey.slice(0, 13)}…</span>
        </p>
      </div>

      {/* Stepper */}
      <nav aria-label="Transfer steps" className="grid grid-cols-5 gap-2">
        {steps.map((s) => (
          <button
            key={s.num}
            type="button"
            disabled={s.num > step}
            onClick={() => s.num < step && setStep(s.num as 1 | 2 | 3 | 4 | 5)}
            className={`py-2 px-2 rounded-lg text-xs font-medium border text-center transition-colors whitespace-nowrap ${
              step === s.num
                ? 'bg-slate-900 text-white border-slate-900'
                : s.num < step
                  ? 'bg-white text-teal-800 border-teal-200 hover:bg-teal-50'
                  : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
            }`}
          >
            {s.num}. {s.label}
          </button>
        ))}
      </nav>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        {/* STEP 1: Destination & Delivery */}
        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-slate-900">1. Choose currency corridor &amp; delivery method</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Sending currency</label>
                <select
                  value={sendCurrency}
                  onChange={(e) => {
                    const nextCode = e.target.value;
                    setSendCurrency(nextCode);
                    const def = getCurrency(nextCode);
                    if (def && direction === 'send') {
                      const num = Number(amountInput.trim());
                      let next = amountInput.trim();
                      if (def.decimals === 0 && next.includes('.')) {
                        next = String(Math.round(num || 0));
                      }
                      if (Number(next) < Number(def.minSendUnits)) {
                        const bumped = Math.ceil((Number(def.minSendUnits) * 2) / 10) * 10;
                        next = def.decimals === 0 ? String(bumped) : bumped.toFixed(def.decimals);
                      }
                      if (next !== amountInput) setAmountInput(next);
                    }
                  }}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {sendable.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Receiving currency</label>
                <select
                  value={receiveCurrency}
                  onChange={(e) => {
                    const nextCode = e.target.value;
                    setReceiveCurrency(nextCode);
                    const def = getCurrency(nextCode);
                    if (def && direction === 'receive' && def.decimals === 0 && amountInput.includes('.')) {
                      setAmountInput(String(Math.round(Number(amountInput) || 0)));
                    }
                  }}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {receivable
                    .filter((c) => c.code !== sendCurrency)
                    .map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} — {c.name} ({c.country})
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Delivery rail</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(['bank_deposit', 'mobile_wallet', 'instant_rail'] as const).map((dm) => (
                  <button
                    key={dm}
                    type="button"
                    onClick={() => setDeliveryMethod(dm)}
                    className={`p-3 rounded-lg border text-left text-xs font-medium transition-colors ${
                      deliveryMethod === dm
                        ? 'border-teal-700 bg-teal-50/70 text-teal-900'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    {dm === 'bank_deposit' && 'Bank Account Deposit'}
                    {dm === 'mobile_wallet' && 'Mobile Money Wallet'}
                    {dm === 'instant_rail' && 'Instant Local Rail'}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
              >
                <span>Continue to amount</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: Amount & Locked Quote */}
        {step === 2 && (
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-slate-900">2. Enter amount &amp; lock exchange rate</h2>

            <div className="flex gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setDirection('send')}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md ${
                  direction === 'send' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Specify amount to send ({sendCurrency})
              </button>
              <button
                type="button"
                onClick={() => setDirection('receive')}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md ${
                  direction === 'receive' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Specify amount recipient gets ({receiveCurrency})
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {direction === 'send' ? `Amount in ${sendCurrency}` : `Target amount in ${receiveCurrency}`}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full px-3.5 py-2.5 text-lg font-mono tabular-nums font-semibold border border-slate-300 rounded-lg"
              />
            </div>

            {quoteError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                {quoteError}
              </div>
            )}

            {quote && (
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-600">Simulated exchange rate</span>
                  <span className="font-mono tabular-nums font-semibold">
                    1 {sendCurrency} = {quote.breakdown.exchangeRate} {receiveCurrency}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">You pay total</span>
                  <span className="font-mono tabular-nums font-semibold">{quote.breakdown.totalPayableFormatted}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Included fees</span>
                  <span className="font-mono tabular-nums">{quote.breakdown.totalFeeFormatted}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200 font-semibold text-slate-900">
                  <span>Recipient receives</span>
                  <span className="font-mono tabular-nums text-sm">{quote.breakdown.receiveAmountFormatted}</span>
                </div>
              </div>
            )}

            <div className="pt-2 flex justify-between">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back</span>
              </button>
              <button
                type="button"
                disabled={!quote || quoteLoading}
                onClick={() => setStep(3)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold disabled:opacity-50"
              >
                <span>Select recipient</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Select or Add Recipient */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                3. Select {receiveCurrency} recipient
              </h2>
              <button
                type="button"
                onClick={() => setShowAddRecipient((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:underline"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{showAddRecipient ? 'Choose saved recipient' : 'Add new recipient'}</span>
              </button>
            </div>

            {submitError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                {submitError}
              </div>
            )}

            {showAddRecipient ? (
              <form onSubmit={handleCreateRecipientInline} className="space-y-3 p-4 border border-slate-200 rounded-lg bg-slate-50">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Recipient full name</label>
                    <input
                      required
                      value={newRecName}
                      onChange={(e) => setNewRecName(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      placeholder="Full legal or business name"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Destination country</label>
                    <select
                      value={newRecCountry}
                      onChange={(e) => setNewRecCountry(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                    >
                      {countryOptions.map((p) => (
                        <option key={p.countryCode} value={p.countryCode}>
                          {p.countryName} ({p.defaultCurrency})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {countryProfile.fields.map((f) => {
                  const val =
                    f.key === 'bankName'
                      ? newRecBankName
                      : f.key === 'accountNumber'
                        ? newRecAccount
                        : f.key === 'routingCode'
                          ? newRecRouting
                          : f.key === 'iban'
                            ? newRecIban
                            : f.key === 'swiftBic'
                              ? newRecSwiftBic
                              : newRecMobile;
                  const setter =
                    f.key === 'bankName'
                      ? setNewRecBankName
                      : f.key === 'accountNumber'
                        ? setNewRecAccount
                        : f.key === 'routingCode'
                          ? setNewRecRouting
                          : f.key === 'iban'
                            ? setNewRecIban
                            : f.key === 'swiftBic'
                              ? setNewRecSwiftBic
                              : setNewRecMobile;

                  return (
                    <div key={f.key}>
                      <label className="block text-xs font-medium text-slate-700 mb-1">{f.label}</label>
                      <input
                        required={f.required && (deliveryMethod !== 'mobile_wallet' || f.key === 'mobileNumber')}
                        value={val}
                        onChange={(e) => setter(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                        placeholder={f.placeholder}
                      />
                    </div>
                  );
                })}

                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                >
                  Save &amp; select recipient
                </button>
              </form>
            ) : recipients.length === 0 ? (
              <div className="p-6 text-center border border-dashed border-slate-300 rounded-lg space-y-2">
                <p className="text-sm text-slate-600">No saved recipients accept {receiveCurrency} yet.</p>
                <button
                  type="button"
                  onClick={() => setShowAddRecipient(true)}
                  className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold"
                >
                  Create {receiveCurrency} recipient
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {recipients.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedRecipientId(r.id)}
                    className={`w-full p-4 rounded-lg border text-left flex items-center justify-between transition-colors ${
                      selectedRecipientId === r.id
                        ? 'border-teal-700 bg-teal-50/60'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{r.fullName}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {r.bankName || r.deliveryMethod.replace('_', ' ')} · {r.maskedIdentifier} · {r.countryCode}
                      </p>
                    </div>
                    {selectedRecipientId === r.id && (
                      <CheckCircle2 className="h-4 w-4 text-teal-700 shrink-0" />
                    )}
                  </button>
                ))}
              </div>
            )}

            <div className="pt-2 flex justify-between">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back</span>
              </button>
              <button
                type="button"
                disabled={!selectedRecipientId}
                onClick={() => setStep(4)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold disabled:opacity-50"
              >
                <span>Choose funding method</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: Funding Method */}
        {step === 4 && (
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-slate-900">4. Choose how to fund this transfer</h2>

            <div className="space-y-2.5">
              {Object.values(FUNDING_METHODS).map((m) => (
                <button
                  key={m.code}
                  type="button"
                  onClick={() => setFundingMethod(m.code)}
                  className={`w-full p-4 rounded-lg border text-left transition-colors ${
                    fundingMethod === m.code
                      ? 'border-teal-700 bg-teal-50/60'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">{m.label}</span>
                    <span className="text-xs font-medium text-slate-600">{m.estimatedSettlement}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">{m.description}</p>
                </button>
              ))}
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2">
              <Lock className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
              <span>
                ClearBridge never collects or stores raw card numbers. Production card/wallet funding uses provider-hosted tokenization; demo mode records a simulated token reference.
              </span>
            </div>

            <div className="pt-2 flex justify-between">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back</span>
              </button>
              <button
                type="button"
                onClick={() => setStep(5)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
              >
                <span>Review transfer</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 5: Final Review & Idempotent Submission */}
        {step === 5 && quote && selectedRecipient && (
          <div className="space-y-5">
            <h2 className="text-base font-semibold text-slate-900">5. Review &amp; confirm simulated transfer</h2>

            {submitError && (
              <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                {submitError}
              </div>
            )}

            <dl className="divide-y divide-slate-100 border border-slate-200 rounded-lg px-4 text-sm">
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-600">Recipient</dt>
                <dd className="font-semibold text-slate-900 text-right">
                  {selectedRecipient.fullName} ({selectedRecipient.maskedIdentifier})
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-600">You send</dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900">
                  {quote.breakdown.sendAmountFormatted}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-600">Total fees</dt>
                <dd className="font-mono tabular-nums text-slate-900">
                  {quote.breakdown.totalFeeFormatted}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-600">Locked rate (Simulated)</dt>
                <dd className="font-mono tabular-nums text-slate-900">
                  1 {sendCurrency} = {quote.breakdown.exchangeRate} {receiveCurrency}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-600">Recipient gets</dt>
                <dd className="font-mono tabular-nums text-base font-bold text-teal-800">
                  {quote.breakdown.receiveAmountFormatted}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-600">Funding method</dt>
                <dd className="text-slate-900">{FUNDING_METHODS[fundingMethod].label.split(' (')[0]}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-600">Estimated arrival</dt>
                <dd className="text-slate-900">{quote.breakdown.estimatedArrival}</dd>
              </div>
            </dl>

            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
              <span>
                <strong>Simulation confirmation:</strong> Confirming creates a simulated transfer and double-entry ledger journal in the local database. No real funds will be debited or transmitted.
              </span>
            </div>

            <div className="pt-2 flex justify-between">
              <button
                type="button"
                onClick={() => setStep(4)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmTransfer()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold disabled:opacity-60"
              >
                <span>{submitting ? 'Submitting...' : 'Confirm simulated transfer'}</span>
                <CheckCircle2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
