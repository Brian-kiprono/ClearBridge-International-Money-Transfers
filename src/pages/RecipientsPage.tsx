import React, { useCallback, useEffect, useState } from 'react';
import { Edit2, Plus, Search, Star, Trash2 } from 'lucide-react';
import {
  getAllCurrencies,
  getCountryRecipientProfile,
  getRecipientCountryOptions,
  type DeliveryMethodCode,
} from '../config/platform';
import { apiRequest } from '../lib/api';
import type { Recipient } from '../shared/types';

export function RecipientsPage() {
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [nickname, setNickname] = useState('');
  const [countryCode, setCountryCode] = useState('GB');
  const [currency, setCurrency] = useState('GBP');
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethodCode>('bank_deposit');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [routingCode, setRoutingCode] = useState('');
  const [iban, setIban] = useState('');
  const [swiftBic, setSwiftBic] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [isPreferred, setIsPreferred] = useState(false);

  const loadRecipients = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ recipients: Recipient[] }>(
        `/api/recipients?q=${encodeURIComponent(search)}`
      );
      setRecipients(res.recipients);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load recipients');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadRecipients();
    }, 150);
    return () => clearTimeout(t);
  }, [loadRecipients]);

  const handleCountryChange = (code: string) => {
    setCountryCode(code);
    const prof = getCountryRecipientProfile(code);
    setCurrency(prof.defaultCurrency);
    setDeliveryMethod(prof.deliveryMethods[0] || 'bank_deposit');
  };

  const resetForm = () => {
    setEditingId(null);
    setFullName('');
    setNickname('');
    setBankName('');
    setAccountNumber('');
    setRoutingCode('');
    setIban('');
    setSwiftBic('');
    setMobileNumber('');
    setIsPreferred(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const payload = {
      fullName,
      nickname: nickname || null,
      countryCode,
      currency,
      deliveryMethod,
      bankName: bankName || null,
      accountNumber: accountNumber || null,
      routingCode: routingCode || null,
      iban: iban || null,
      swiftBic: swiftBic || null,
      mobileNumber: mobileNumber || null,
      isPreferred,
    };

    try {
      if (editingId) {
        await apiRequest(`/api/recipients/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/recipients', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setShowForm(false);
      resetForm();
      await loadRecipients();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save recipient');
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await apiRequest(`/api/recipients/${id}`, { method: 'DELETE' });
      await loadRecipients();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete recipient');
    }
  };

  const profile = getCountryRecipientProfile(countryCode);
  const countryOptions = getRecipientCountryOptions();
  const receivableCurrencies = getAllCurrencies().filter((c) => c.supportsReceive);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">Recipients</h1>
          <p className="text-xs text-slate-500 mt-1">
            Country-specific payout profiles. Account identifiers are encrypted server-side and masked on display.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            resetForm();
            setShowForm((v) => !v);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>{showForm ? 'Close form' : 'Add recipient'}</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
          {error}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">
            {editingId ? 'Update recipient details' : 'New recipient'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full name</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Recipient legal or business name"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nickname (optional)</label>
              <input
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="e.g. UK Contractor"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Destination country</label>
              <select
                value={countryCode}
                onChange={(e) => handleCountryChange(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {countryOptions.map((p) => (
                  <option key={p.countryCode} value={p.countryCode}>
                    {p.countryName} ({p.defaultCurrency})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payout currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {receivableCurrencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Delivery method</label>
              <select
                value={deliveryMethod}
                onChange={(e) => setDeliveryMethod(e.target.value as DeliveryMethodCode)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {profile.deliveryMethods.map((m) => (
                  <option key={m} value={m}>
                    {m.replace('_', ' ')}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {profile.fields.map((f) => {
              const val =
                f.key === 'bankName'
                  ? bankName
                  : f.key === 'accountNumber'
                    ? accountNumber
                    : f.key === 'routingCode'
                      ? routingCode
                      : f.key === 'iban'
                        ? iban
                        : f.key === 'swiftBic'
                          ? swiftBic
                          : mobileNumber;
              const setter =
                f.key === 'bankName'
                  ? setBankName
                  : f.key === 'accountNumber'
                    ? setAccountNumber
                    : f.key === 'routingCode'
                      ? setRoutingCode
                      : f.key === 'iban'
                        ? setIban
                        : f.key === 'swiftBic'
                          ? setSwiftBic
                          : setMobileNumber;
              return (
                <div key={f.key}>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{f.label}</label>
                  <input
                    required={f.required && (deliveryMethod !== 'mobile_wallet' || f.key === 'mobileNumber')}
                    value={val}
                    onChange={(e) => setter(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    placeholder={f.placeholder}
                  />
                  <p className="text-[11px] text-slate-400 mt-0.5">{f.patternHint}</p>
                </div>
              );
            })}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={isPreferred}
              onChange={(e) => setIsPreferred(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Save as preferred recipient</span>
          </label>

          <div className="flex gap-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
            >
              {editingId ? 'Save changes' : 'Create recipient'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Search Bar */}
      <div className="relative max-w-sm">
        <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search recipients by name or bank..."
          className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
        />
      </div>

      {/* Recipients List */}
      {loading ? (
        <div className="h-40 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : recipients.length === 0 ? (
        <div className="p-10 bg-white border border-slate-200 rounded-xl text-center space-y-2">
          <p className="text-sm text-slate-600">No recipients match your search.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {recipients.map((r) => (
            <div key={r.id} className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 truncate">{r.fullName}</h3>
                  {r.isPreferred && <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500 shrink-0" />}
                </div>
                {r.nickname && <p className="text-xs text-slate-500">{r.nickname}</p>}
                <p className="text-xs font-mono text-slate-600">
                  {r.countryCode} · {r.currency} · {r.maskedIdentifier}
                </p>
                <p className="text-[11px] text-slate-500">
                  {r.bankName || r.deliveryMethod.replace('_', ' ')}
                  {r.routingCodeMasked ? ` · Routing ${r.routingCodeMasked}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(r.id);
                    setFullName(r.fullName);
                    setNickname(r.nickname || '');
                    setCountryCode(r.countryCode);
                    setCurrency(r.currency);
                    setDeliveryMethod(r.deliveryMethod);
                    setBankName(r.bankName || '');
                    setIsPreferred(r.isPreferred);
                    setShowForm(true);
                  }}
                  className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                  title="Edit recipient"
                >
                  <Edit2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(r.id)}
                  className="p-2 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50"
                  title="Remove recipient"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
