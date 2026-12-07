import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Globe2,
  Lock,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { ConversionCalculator } from '../components/ConversionCalculator';
import { useAuth } from '../context/AuthContext';
import { CURRENCY_REGISTRY, FUNDING_METHODS, getAllCurrencies } from '../config/platform';
import { apiRequest } from '../lib/api';
import { fromMinorUnits } from '../lib/money';
import type { ExchangeRateRecord, PricingRule, TransferQuote } from '../shared/types';

export function HomePage() {
  const { user, navigate } = useAuth();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const handleStartTransfer = (quote: TransferQuote) => {
    const params = new URLSearchParams({
      send: quote.sendCurrency,
      receive: quote.receiveCurrency,
      amount: fromMinorUnits(quote.breakdown.sendAmountMinor, quote.sendCurrency),
      funding: quote.breakdown.fundingMethod,
    });
    if (user) {
      navigate(`/app/send?${params.toString()}`);
    } else {
      navigate(`/login?next=${encodeURIComponent(`/app/send?${params.toString()}`)}`);
    }
  };

  const faqs = [
    {
      q: 'Are transfers executed on live banking rails in this environment?',
      a: 'No. In Demonstration Mode, all balances, exchange rates, payment collections, and payouts are simulated inside a local double-entry ledger. No real customer funds are collected or transmitted.',
    },
    {
      q: 'How does ClearBridge protect against duplicate charges or partial failures?',
      a: 'Every transfer request enforces a unique per-user idempotency key and commits transfer records, event timelines, and balanced double-entry ledger journals inside an atomic database transaction.',
    },
    {
      q: 'How are live exchange rates and payment partners integrated later?',
      a: 'ClearBridge isolates external providers behind TypeScript adapter interfaces (ExchangeRateProvider, PaymentCollectionProvider, PayoutProvider, IdentityVerificationProvider). Swapping from demo mode to live partners requires configuring credentials without rewriting core business logic.',
    },
    {
      q: 'Why does ClearBridge separate transfer fees and funding method fees?',
      a: 'Card networks and mobile wallets carry distinct processing costs compared to local bank transfers. Displaying each fee component separately lets users choose the lowest-cost funding option.',
    },
  ];

  return (
    <div>
      {/* Demo environment disclosure strip */}
      <div className="bg-slate-900 text-slate-200 text-xs py-2 px-4 text-center border-b border-slate-800">
        Demonstration Environment · Simulated exchange rates and double-entry ledger active · No real money movement occurs
      </div>

      {/* Hero Section: Asymmetric Split with Dominant Focal Calculator */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          <div className="lg:col-span-7 space-y-6">
            <p className="text-xs font-medium text-teal-800">
              Cross-border payments · Double-entry ledger · Transparent pricing
            </p>
            <h1
              className="font-display font-bold text-slate-900 tracking-tight leading-[1.1]"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
            >
              Send money internationally with complete fee visibility.
            </h1>
            <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
              ClearBridge gives individuals and international teams a single transparent view of exchange rates, funding fees, recipient verification, and step-by-step settlement tracking.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => navigate(user ? '/app/send' : '/register')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <span>{user ? 'Start a transfer' : 'Create demo account'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/how-it-works')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium transition-colors whitespace-nowrap"
              >
                <span>Explore architecture</span>
              </button>
            </div>

            {/* Hero Editorial Photograph */}
            <div className="mt-8 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 aspect-[16/9]">
              {!heroImgFailed ? (
                <img
                  src="/src/assets/images/hero_crossborder_finance_1796644993876.jpg"
                  alt="Sunlit international financial atrium representing ClearBridge institutional infrastructure"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-slate-800 text-slate-200 p-8 text-sm">
                  ClearBridge Cross-Border Financial Infrastructure
                </div>
              )}
            </div>
          </div>

          {/* Focal Anchor: Live Server-Quoted Transfer Calculator */}
          <div className="lg:col-span-5">
            <ConversionCalculator onStartTransfer={handleStartTransfer} />
          </div>
        </div>

        {/* Full-Width 4-Column Architectural Proof Row Below Split */}
        <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pt-8 border-t border-slate-200">
          <div>
            <p className="font-mono tabular-nums text-2xl font-bold text-slate-900">
              {Object.keys(CURRENCY_REGISTRY).length} currencies
            </p>
            <p className="text-xs text-slate-600 mt-1">Centralized currency registry with minor-unit precision</p>
          </div>
          <div>
            <p className="font-mono tabular-nums text-2xl font-bold text-slate-900">15 min lock</p>
            <p className="text-xs text-slate-600 mt-1">Server-signed transfer quotes validated before execution</p>
          </div>
          <div>
            <p className="font-mono tabular-nums text-2xl font-bold text-slate-900">100% balanced</p>
            <p className="text-xs text-slate-600 mt-1">Atomic double-entry ledger debits and credits per transfer</p>
          </div>
          <div>
            <p className="font-mono tabular-nums text-2xl font-bold text-slate-900">0 hidden markups</p>
            <p className="text-xs text-slate-600 mt-1">Separated transfer fee and funding method breakdown</p>
          </div>
        </div>
      </section>

      {/* Numbered Mechanism Sequence (01 - 04) */}
      <section className="bg-white border-y border-slate-200 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Four stages from quote to verifiable settlement
            </h2>
            <p className="text-sm sm:text-base text-slate-600 mt-2">
              Every stage updates immutable event logs and server-verified transaction state.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                num: '01. Lock transparent quote',
                desc: 'Choose send or receive target amounts. Server-side decimal arithmetic computes exact fees across funding methods.',
              },
              {
                num: '02. Country-specific recipient',
                desc: 'Forms adapt dynamically to UK Sort Codes, SEPA IBANs, US ABA routing, Nigerian NUBAN, or Kenyan M-Pesa.',
              },
              {
                num: '03. Idempotent submission',
                desc: 'Unique idempotency keys prevent double execution under network retries and post balanced ledger journals.',
              },
              {
                num: '04. Event-driven tracking',
                desc: 'Track payment collection, compliance review, payout dispatch, and settlement confirmation with CSV/PDF statements.',
              },
            ].map((item) => (
              <div key={item.num} className="p-6 rounded-xl border border-slate-200 bg-slate-50/50">
                <h3 className="text-base font-semibold text-slate-900">{item.num}</h3>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Editorial Asymmetric Feature Split */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
            <img
              src="/src/assets/images/global_corridors_editorial_1796644994535.jpg"
              alt="Small business owner reviewing cross-border supplier invoices"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover min-h-[300px]"
            />
          </div>
          <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Built for personal transfers and cross-border business operations.
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Manage personal family remittances or supplier invoices from one workspace. Store masked recipient accounts securely, export audit-ready CSV and PDF statements, and inspect exact double-entry journal lines for every transaction.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="p-4 rounded-lg border border-slate-200 bg-white">
                <Globe2 className="h-5 w-5 text-teal-700 mb-2" />
                <h3 className="text-sm font-semibold text-slate-900">Interchangeable providers</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Clean adapter boundaries for exchange rates, card tokenization, regional payouts, and KYC screening.
                </p>
              </div>
              <div className="p-4 rounded-lg border border-slate-200 bg-white">
                <Lock className="h-5 w-5 text-teal-700 mb-2" />
                <h3 className="text-sm font-semibold text-slate-900">Server-side authority</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Client browsers never calculate authoritative balances, modify ledger entries, or bypass role checks.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Security Architecture Split */}
      <section className="bg-slate-900 text-white py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              Honest financial engineering without fabricated guarantees.
            </h2>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              ClearBridge enforces strict cryptographic password hashing, encrypted recipient identifiers, webhook signature verification, and immutable audit trails—while remaining transparent about what requires licensed banking partners prior to commercial launch.
            </p>
            <ul className="space-y-2.5 text-sm text-slate-200">
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>Decimal-safe integer minor-unit arithmetic across all currencies</span>
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>Role-based access control separating customers, compliance, and admins</span>
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>Clear separation between simulated demonstration mode and live rails</span>
              </li>
            </ul>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => navigate('/security')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 transition-colors"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Read security architecture</span>
              </button>
            </div>
          </div>
          <div className="lg:col-span-6 rounded-xl overflow-hidden border border-slate-700 aspect-[4/3]">
            <img
              src="/src/assets/images/security_vault_architecture_1796644993192.jpg"
              alt="Precision brushed steel and slate stone architecture symbolizing financial security"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* FAQ Accordion */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mb-8">
          Frequently asked questions
        </h2>
        <div className="divide-y divide-slate-200 border-y border-slate-200">
          {faqs.map((item, idx) => (
            <div key={item.q} className="py-4">
              <button
                type="button"
                onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                className="w-full flex items-center justify-between gap-4 text-left text-sm sm:text-base font-semibold text-slate-900 py-1"
              >
                <span>{item.q}</span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                    openFaq === idx ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {openFaq === idx && (
                <p className="mt-2.5 text-sm text-slate-600 leading-relaxed pr-8">{item.a}</p>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export function AboutPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
      <div className="space-y-3">
        <p className="text-xs font-medium text-teal-700">About ClearBridge</p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
          Built to make cross-border money movement transparent by design.
        </h1>
        <p className="text-base text-slate-600 leading-relaxed">
          ClearBridge is an international money transfer platform engineered around honest fee disclosure, double-entry ledger integrity, and modular payment-partner adapters.
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4">
        <div className="p-6 bg-white border border-slate-200 rounded-xl">
          <h2 className="text-base font-semibold text-slate-900">Engineering First Principles</h2>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            Every transaction records balanced debit and credit entries in minor units, validates idempotency keys, and enforces strict server-side ownership checks.
          </p>
        </div>
        <div className="p-6 bg-white border border-slate-200 rounded-xl">
          <h2 className="text-base font-semibold text-slate-900">Regulatory Honesty</h2>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            This software does not claim banking licenses or regulatory authorizations. Live international transfers require executed agreements with licensed settlement partners and jurisdictional KYC/AML programs.
          </p>
        </div>
      </div>
    </div>
  );
}

export function HowItWorksPage() {
  const { navigate } = useAuth();
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
      <div className="max-w-2xl space-y-3">
        <p className="text-xs font-medium text-teal-700">Transfer lifecycle</p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
          How a ClearBridge transfer moves from quote to settlement
        </h1>
      </div>

      <div className="space-y-4">
        {[
          {
            step: 'Step 1 — Server-Authoritative Quote',
            detail:
              'You choose source and destination currencies plus whether to fix the send or receive amount. Our server queries the active exchange-rate adapter and pricing rules, locking a 15-minute quote.',
          },
          {
            step: 'Step 2 — Country-Validated Recipient',
            detail:
              'Recipient forms collect only the fields required by the destination clearing network (Sort Code, IBAN, ABA, IFSC, NUBAN, or Mobile Wallet), encrypting account identifiers at rest.',
          },
          {
            step: 'Step 3 — Tokenized Funding & Double-Entry Posting',
            detail:
              'You select a funding method (Bank Transfer, Debit Card, Credit Card, or Mobile Money). Upon confirmation, an idempotent server transaction records balanced ledger journals.',
          },
          {
            step: 'Step 4 — Event Timeline & Reconciliation',
            detail:
              'Each state transition—from awaiting payment to payout settlement—is recorded as an immutable transfer event and reflected in downloadable CSV and PDF statements.',
          },
        ].map((item) => (
          <div key={item.step} className="p-6 bg-white border border-slate-200 rounded-xl">
            <h2 className="text-base font-semibold text-slate-900">{item.step}</h2>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{item.detail}</p>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={() => navigate('/register')}
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
      >
        <span>Try the guided transfer workflow</span>
        <ArrowRight className="h-4 w-4" />
      </button>
    </div>
  );
}

export function PricingPage() {
  const [rules, setRules] = useState<PricingRule[]>([]);

  useEffect(() => {
    apiRequest<{ pricingRules: PricingRule[] }>('/api/pricing-rules')
      .then((res) => setRules(res.pricingRules))
      .catch(() => {});
  }, []);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
      <div className="max-w-2xl space-y-3">
        <p className="text-xs font-medium text-teal-700">Pricing &amp; Fee Rules</p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
          Transparent server-configured transfer pricing
        </h1>
        <p className="text-sm sm:text-base text-slate-600">
          Every fee is computed from server-side pricing rules and displayed before you confirm. No artificial competitor comparisons or hidden rate spreads are added in demo mode.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
            <tr>
              <th className="py-3 px-4 font-semibold">Funding Method</th>
              <th className="py-3 px-4 font-semibold text-right">Fixed Fee (USD eq.)</th>
              <th className="py-3 px-4 font-semibold text-right">Variable Rail Surcharge</th>
              <th className="py-3 px-4 font-semibold text-right">Min / Max Fee</th>
              <th className="py-3 px-4 font-semibold">Estimated Arrival</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rules.map((r) => (
              <tr key={r.id}>
                <td className="py-3.5 px-4 font-medium text-slate-900">
                  {FUNDING_METHODS[r.fundingMethod]?.label || r.fundingMethod}
                </td>
                <td className="py-3.5 px-4 text-right font-mono tabular-nums">${r.fixedFeeUsd}</td>
                <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                  0.35% + {(r.percentageFeeBps / 100).toFixed(2)}%
                </td>
                <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                  ${r.minFeeUsd} / ${r.maxFeeUsd}
                </td>
                <td className="py-3.5 px-4 text-slate-600">{r.estimatedDelivery}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function CurrenciesPage() {
  const currencies = getAllCurrencies();
  const [base, setBase] = useState('USD');
  const [rates, setRates] = useState<ExchangeRateRecord[]>([]);
  const [search, setSearch] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState<'all' | 'active' | 'indicative_only'>('all');

  useEffect(() => {
    const targets = Object.keys(CURRENCY_REGISTRY)
      .filter((c) => c !== base)
      .join(',');
    apiRequest<{ rates: ExchangeRateRecord[] }>(`/api/rates?base=${base}&targets=${targets}`)
      .then((res) => setRates(res.rates))
      .catch(() => {});
  }, [base]);

  const filtered = currencies.filter((c) => {
    if (availabilityFilter !== 'all' && c.availability !== availabilityFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.code.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) ||
      c.country.toLowerCase().includes(q)
    );
  });

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="text-xs font-medium text-teal-700">
            Centralized Currency Registry · {currencies.length} ISO 4217 currencies
          </p>
          <h1 className="font-display text-3xl font-bold text-slate-900 tracking-tight">
            Supported currencies &amp; indicative rates
          </h1>
          <p className="text-sm text-slate-600">
            Availability reflects configured demonstration corridors. Currencies marked indicative only are available for rate conversion but are not enabled for simulated payout settlement.
          </p>
        </div>
        <div>
          <label htmlFor="base-select" className="block text-xs font-medium text-slate-600 mb-1">
            Base currency
          </label>
          <select
            id="base-select"
            value={base}
            onChange={(e) => setBase(e.target.value)}
            className="px-3 py-2 text-sm font-medium bg-white border border-slate-300 rounded-lg"
          >
            {currencies.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Search & Availability Filter Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by code, currency name, or country..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          {(
            [
              ['all', `All (${currencies.length})`],
              ['active', `Active corridors (${currencies.filter((c) => c.availability === 'active').length})`],
              ['indicative_only', 'Indicative only'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setAvailabilityFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                availabilityFilter === key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
            <tr>
              <th className="py-3 px-4 font-semibold">Currency</th>
              <th className="py-3 px-4 font-semibold">Country / Region</th>
              <th className="py-3 px-4 font-semibold text-right">Decimals</th>
              <th className="py-3 px-4 font-semibold text-right">Rate (1 {base})</th>
              <th className="py-3 px-4 font-semibold">Status</th>
              <th className="py-3 px-4 font-semibold">Rate Source</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                  No currencies match &ldquo;{search}&rdquo;.
                </td>
              </tr>
            ) : (
              filtered.map((c) => {
                const rate = rates.find((r) => r.quoteCurrency === c.code);
                return (
                  <tr key={c.code} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      <span className="font-mono">{c.code}</span>{' '}
                      <span className="font-normal text-slate-500">· {c.name}</span>
                    </td>
                    <td className="py-3 px-4 text-slate-600">{c.country}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{c.decimals}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                      {c.code === base ? '1.000000' : rate?.rate || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {c.availability === 'active' ? (
                        <span className="text-emerald-700 font-medium">Active (Demo Corridor)</span>
                      ) : (
                        <span className="text-amber-700 font-medium">Indicative Rate Only</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500">
                      {rate?.isSimulated ? 'Simulated Demo' : rate?.providerLabel || 'Configured Registry'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SecurityPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
      <div className="space-y-3">
        <p className="text-xs font-medium text-teal-700">Security &amp; Compliance Architecture</p>
        <h1 className="font-display text-3xl font-bold text-slate-900 tracking-tight">
          Defense-in-depth for financial data and ledger integrity
        </h1>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {[
          {
            title: 'Double-Entry Ledger Accounting',
            body: 'Balances are never overwritten directly. Every transfer posts balanced debit and credit journal entries inside an atomic database transaction.',
          },
          {
            title: 'Cryptographic Credential Protection',
            body: 'Passwords are salted and hashed with scrypt. Recipient bank identifiers are encrypted with AES-256-GCM at rest and masked in UI responses.',
          },
          {
            title: 'Idempotency & Replay Protection',
            body: 'Client-generated idempotency keys and webhook event deduplication ensure network retries never trigger duplicate transfers.',
          },
          {
            title: 'KYC/AML Partner Readiness',
            body: 'Identity verification and sanctions screening interfaces are prepared for external providers (Sumsub, Onfido, Persona). Demo mode never collects real ID documents.',
          },
        ].map((card) => (
          <div key={card.title} className="p-6 bg-white border border-slate-200 rounded-xl">
            <h2 className="text-base font-semibold text-slate-900">{card.title}</h2>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">{card.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HelpPage() {
  const { navigate } = useAuth();
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
      <h1 className="font-display text-3xl font-bold text-slate-900 tracking-tight">Help Center</h1>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="p-6 bg-white border border-slate-200 rounded-xl space-y-2">
          <h2 className="text-base font-semibold text-slate-900">Testing in Demonstration Mode</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Use the one-click Demo Customer sign-in on the login page to inspect pre-seeded simulated balances, recipients, and double-entry ledger histories—or register a brand-new account.
          </p>
        </div>
        <div className="p-6 bg-white border border-slate-200 rounded-xl space-y-2">
          <h2 className="text-base font-semibold text-slate-900">Advancing Simulated Transfers</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Newly submitted transfers enter the simulated payout rail. Open any transfer from Transactions and click &ldquo;Simulate Payout Settlement&rdquo; to observe completion journal entries.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => navigate('/contact')}
        className="px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
      >
        Contact engineering support
      </button>
    </div>
  );
}

export function ContactPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setResult(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/public/contact', {
        method: 'POST',
        body: JSON.stringify({ name, email, subject, message }),
      });
      setResult(res.message);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-slate-900 tracking-tight">Contact ClearBridge</h1>
        <p className="text-sm text-slate-600 mt-1">
          Submit a technical or product inquiry. Inquiries are stored in the local database.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        {result && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
            {result}
          </div>
        )}
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            placeholder="Alex Rivera"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
          <input
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            placeholder="alex@company.example"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
          <input
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            placeholder="Corridor integration inquiry"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Message</label>
          <textarea
            required
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            placeholder="Describe your integration question..."
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold disabled:opacity-60"
        >
          {submitting ? 'Sending...' : 'Send inquiry'}
        </button>
      </form>
    </div>
  );
}

export function LegalDraftPage({ doc }: { doc: 'privacy' | 'terms' | 'cookies' }) {
  const titles = {
    privacy: 'Privacy Policy (Draft Template)',
    terms: 'Terms of Service (Draft Template)',
    cookies: 'Cookie Policy (Draft Template)',
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
      <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
        <strong>Legal Draft Notice:</strong> This document is a structural template provided for software demonstration only. It requires jurisdiction-specific legal counsel review before commercial launch.
      </div>
      <h1 className="font-display text-3xl font-bold text-slate-900 tracking-tight">{titles[doc]}</h1>
      <div className="prose prose-slate text-sm space-y-4 text-slate-700 leading-relaxed bg-white p-6 rounded-xl border border-slate-200">
        <p>
          1. <strong>Scope &amp; Demonstration Status.</strong> ClearBridge operates in Demonstration Mode unless explicitly connected to licensed payment, banking, and identity verification providers in production.
        </p>
        <p>
          2. <strong>Data Minimization &amp; Storage.</strong> Account details, masked recipient profiles, and transaction audit trails are processed strictly for operating the transfer workflow. Sensitive banking identifiers are encrypted server-side.
        </p>
        <p>
          3. <strong>Regulatory Disclosures.</strong> Commercial deployment of international remittance services requires appropriate money-transmitter licensing, safeguarding of customer funds, KYC/AML controls, and sanctions screening in each operating jurisdiction.
        </p>
      </div>
    </div>
  );
}
