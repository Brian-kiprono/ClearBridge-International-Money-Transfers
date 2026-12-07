import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Download,
  Plus,
  Send,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, downloadCsvStatement } from '../lib/api';
import { formatMoney } from '../lib/money';
import { StatusIndicator } from '../components/StatusBadge';
import type { CurrencyAccountBalance, TransferRecord } from '../shared/types';

interface DashboardSummary {
  balances: CurrencyAccountBalance[];
  recentTransfers: TransferRecord[];
  metrics: {
    totalTransfers: number;
    pendingTransfers: number;
    completedTransfers: number;
  };
  monthlySeries: Array<{
    month: string;
    transfer_count: number;
    total_send_minor: number;
    send_currency: string;
  }>;
  corridorDistribution: Array<{
    corridor: string;
    count: number;
    volume_minor: number;
  }>;
  isSimulated: boolean;
}

export function DashboardPage() {
  const { user, navigate } = useAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<DashboardSummary>('/api/dashboard/summary')
      .then((res) => setSummary(res))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load dashboard'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-64 bg-slate-200 rounded animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
        {error || 'Dashboard data unavailable'}
      </div>
    );
  }

  const maxMonthlyMinor = Math.max(
    1,
    ...summary.monthlySeries.map((m) => m.total_send_minor)
  );

  return (
    <div className="space-y-8">
      {/* Header & Quick Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Welcome back, {user?.fullName.split(' ')[0]}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {summary.metrics.totalTransfers} total transfers · {summary.metrics.pendingTransfers} pending ·{' '}
            {summary.metrics.completedTransfers} completed · Simulated ledger active
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/app/send')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Send money</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/app/converter')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium whitespace-nowrap"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span>Convert</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/app/recipients')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium whitespace-nowrap"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Add recipient</span>
          </button>
          <button
            type="button"
            onClick={() => void downloadCsvStatement()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Simulated Multi-Currency Ledger Balances */}
      <section aria-labelledby="balances-heading">
        <div className="flex items-center justify-between mb-3">
          <h2 id="balances-heading" className="text-sm font-semibold text-slate-900">
            Currency ledger accounts (Simulated demo balances)
          </h2>
          <span className="text-xs text-slate-500">Computed from immutable ledger entries</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {summary.balances.map((b) => (
            <div key={b.id} className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-semibold text-slate-700">{b.currency} Account</span>
                <span>Simulated</span>
              </div>
              <p className="mt-2 font-mono tabular-nums text-2xl font-bold text-slate-900">
                {b.balanceFormatted}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Non-withdrawable demo ledger balance
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Analytics Row: Monthly Volume & Corridor Distribution */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Monthly outgoing volume</h2>
              <p className="text-xs text-slate-500">Aggregated from simulated transfer activity</p>
            </div>
          </div>

          {summary.monthlySeries.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              No transfer history yet. Create your first simulated transfer to populate activity trends.
            </p>
          ) : (
            <div className="space-y-3 pt-2">
              {summary.monthlySeries.map((row) => {
                const pct = Math.max(8, Math.round((row.total_send_minor / maxMonthlyMinor) * 100));
                return (
                  <div key={`${row.month}-${row.send_currency}`} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-slate-600">{row.month}</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatMoney(row.total_send_minor, row.send_currency)} · {row.transfer_count} transfer{row.transfer_count === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-teal-700 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-1">Corridor distribution</h2>
          <p className="text-xs text-slate-500 mb-4">Most frequently used currency routes</p>

          {summary.corridorDistribution.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No corridors used yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {summary.corridorDistribution.map((c) => (
                <div key={c.corridor} className="py-2.5 flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-slate-800">{c.corridor}</span>
                  <span className="font-mono tabular-nums text-slate-600">
                    {c.count} transfer{c.count === 1 ? '' : 's'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Recent Activity */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Recent transfers</h2>
          <button
            type="button"
            onClick={() => navigate('/app/transfers')}
            className="text-xs font-semibold text-teal-700 hover:underline"
          >
            View all transactions
          </button>
        </div>

        {summary.recentTransfers.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-600">You have not created any simulated transfers yet.</p>
            <button
              type="button"
              onClick={() => navigate('/app/send')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Start your first transfer</span>
            </button>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Reference</th>
                    <th className="py-2.5 px-4 font-semibold">Recipient</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Sent</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Recipient gets</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.recentTransfers.map((t) => (
                    <tr
                      key={t.id}
                      onClick={() => navigate(`/app/transfers/${t.id}`)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900">
                        {t.reference}
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-sm font-medium text-slate-900">{t.recipientName}</p>
                        <p className="text-xs text-slate-500">
                          {t.recipientCountry} · {t.recipientMaskedAccount}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                        {t.sendAmountFormatted}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {t.receiveAmountFormatted}
                      </td>
                      <td className="py-3 px-4">
                        <StatusIndicator status={t.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-500">
                        {t.createdAt.slice(0, 10)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-100">
              {summary.recentTransfers.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => navigate(`/app/transfers/${t.id}`)}
                  className="w-full p-4 text-left hover:bg-slate-50 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900">{t.reference}</span>
                    <StatusIndicator status={t.status} />
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900">{t.recipientName}</span>
                    <span className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                      {t.receiveAmountFormatted}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-mono">
                    Sent {t.sendAmountFormatted} · {t.createdAt.slice(0, 10)}
                  </p>
                </button>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
