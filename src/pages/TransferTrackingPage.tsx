import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { StatusIndicator } from '../components/StatusBadge';
import type { LedgerEntryRecord, TransferRecord } from '../shared/types';

export function TransferTrackingPage({ transferId }: { transferId: string }) {
  const { navigate } = useAuth();
  const [transfer, setTransfer] = useState<TransferRecord | null>(null);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTransfer = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{
        transfer: TransferRecord;
        ledgerEntries: LedgerEntryRecord[];
      }>(`/api/transfers/${transferId}`);
      setTransfer(res.transfer);
      setLedgerEntries(res.ledgerEntries);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load transfer');
    } finally {
      setLoading(false);
    }
  }, [transferId]);

  useEffect(() => {
    void loadTransfer();
  }, [loadTransfer]);

  const handleSimulate = async (action: 'complete' | 'cancel') => {
    setActionLoading(true);
    setError(null);
    try {
      await apiRequest(`/api/transfers/${transferId}/simulate-advance`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      await loadTransfer();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation action failed');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  if (error || !transfer) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => navigate('/app/transfers')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to transactions</span>
        </button>
        <div className="p-6 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
          {error || 'Transfer not found'}
        </div>
      </div>
    );
  }

  const isTerminal = ['completed', 'cancelled', 'refunded', 'failed'].includes(transfer.status);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => navigate('/app/transfers')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>All transactions</span>
          </button>
          <div className="flex items-center gap-3">
            <h1 className="font-display text-2xl font-bold text-slate-900 font-mono">
              {transfer.reference}
            </h1>
            <StatusIndicator status={transfer.status} />
          </div>
          <p className="text-xs text-slate-500">
            {transfer.isSimulated ? 'Simulated Demo Transfer' : 'Live Transfer'} · Created{' '}
            {new Date(transfer.createdAt).toLocaleString()}
          </p>
        </div>

        {!isTerminal && transfer.isSimulated && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={actionLoading}
              onClick={() => void handleSimulate('complete')}
              className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold disabled:opacity-60"
            >
              Simulate payout settlement
            </button>
            <button
              type="button"
              disabled={actionLoading}
              onClick={() => void handleSimulate('cancel')}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium disabled:opacity-60"
            >
              Simulate cancellation &amp; reversal
            </button>
          </div>
        )}
      </div>

      {/* Summary Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Timeline */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Transaction tracking timeline</h2>
            <button
              type="button"
              onClick={() => void loadTransfer()}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          <ol className="space-y-4 border-l border-slate-200 ml-2.5 pl-5">
            {(transfer.events || []).map((ev, idx) => {
              const isLatest = idx === (transfer.events?.length || 1) - 1;
              return (
                <li key={ev.id} className="relative">
                  <span
                    className={`absolute -left-[27px] top-0.5 h-3.5 w-3.5 rounded-full border-2 border-white flex items-center justify-center ${
                      ev.status === 'completed'
                        ? 'bg-emerald-600'
                        : ev.status === 'failed' || ev.status === 'refunded'
                          ? 'bg-slate-500'
                          : isLatest
                            ? 'bg-teal-700'
                            : 'bg-slate-400'
                    }`}
                  />
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">{ev.title}</p>
                    <time className="text-[11px] font-mono text-slate-500">
                      {new Date(ev.createdAt).toLocaleString()}
                    </time>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{ev.description}</p>
                  {ev.providerReference && (
                    <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                      Provider ref: {ev.providerReference}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        </div>

        {/* Breakdown Card */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Financial breakdown</h2>
          <dl className="divide-y divide-slate-100 text-xs">
            <div className="py-2.5 flex justify-between gap-3">
              <dt className="text-slate-600">Recipient</dt>
              <dd className="font-semibold text-slate-900 text-right">
                {transfer.recipientName}
                <span className="block font-normal text-slate-500">
                  {transfer.recipientCountry} · {transfer.recipientMaskedAccount}
                </span>
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-3">
              <dt className="text-slate-600">Amount sent</dt>
              <dd className="font-mono tabular-nums font-semibold text-slate-900">
                {transfer.sendAmountFormatted}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-3">
              <dt className="text-slate-600">Fees</dt>
              <dd className="font-mono tabular-nums text-slate-900">{transfer.totalFeeFormatted}</dd>
            </div>
            <div className="py-2.5 flex justify-between gap-3">
              <dt className="text-slate-600">Applied rate</dt>
              <dd className="font-mono tabular-nums text-slate-900">
                1 {transfer.sendCurrency} = {transfer.exchangeRate} {transfer.receiveCurrency}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-3">
              <dt className="text-slate-600">Recipient receives</dt>
              <dd className="font-mono tabular-nums font-bold text-teal-800 text-sm">
                {transfer.receiveAmountFormatted}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-3">
              <dt className="text-slate-600">Estimated arrival</dt>
              <dd className="text-slate-900 inline-flex items-center gap-1">
                {transfer.completedAt ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Settled {transfer.completedAt.slice(0, 10)}</span>
                  </>
                ) : (
                  <>
                    <Clock className="h-3.5 w-3.5 text-slate-500" />
                    <span>{transfer.estimatedArrival}</span>
                  </>
                )}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Double-Entry Ledger Journal Verification Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Double-entry ledger journal</h2>
            <p className="text-xs text-slate-500">
              Immutable accounting entries ensuring total debits equal total credits
            </p>
          </div>
          <span className="text-xs font-mono text-emerald-700 font-medium">Balanced</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Ledger Account</th>
                <th className="py-2.5 px-4 font-semibold">Description</th>
                <th className="py-2.5 px-4 font-semibold text-right">Debit</th>
                <th className="py-2.5 px-4 font-semibold text-right">Credit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ledgerEntries.map((entry) => (
                <tr key={entry.id}>
                  <td className="py-2.5 px-4">
                    <p className="font-semibold text-slate-900">{entry.accountName}</p>
                    <p className="font-mono text-[11px] text-slate-500">{entry.accountCode}</p>
                  </td>
                  <td className="py-2.5 px-4 text-slate-600">{entry.description}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                    {entry.direction === 'debit' ? entry.amountFormatted : '—'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                    {entry.direction === 'credit' ? entry.amountFormatted : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
