import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileText, Search } from 'lucide-react';
import { getAllCurrencies } from '../config/platform';
import { useAuth } from '../context/AuthContext';
import { apiRequest, downloadCsvStatement, generatePdfStatement } from '../lib/api';
import { StatusIndicator } from '../components/StatusBadge';
import type { TransferRecord } from '../shared/types';

export function TransactionsPage() {
  const { user, navigate } = useAuth();
  const currencies = getAllCurrencies();

  const [transfers, setTransfers] = useState<TransferRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const loadTransfers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: '15',
      });
      if (search.trim()) qs.set('q', search.trim());
      if (statusFilter) qs.set('status', statusFilter);
      if (currencyFilter) qs.set('currency', currencyFilter);
      if (fromDate) qs.set('from', fromDate);
      if (toDate) qs.set('to', toDate);

      const res = await apiRequest<{
        transfers: TransferRecord[];
        pagination: { totalPages: number };
      }>(`/api/transfers?${qs.toString()}`);

      setTransfers(res.transfers);
      setTotalPages(res.pagination.totalPages);
    } finally {
      setLoading(false);
    }
  }, [currencyFilter, fromDate, page, search, statusFilter, toDate]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadTransfers();
    }, 150);
    return () => clearTimeout(t);
  }, [loadTransfers]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Transactions &amp; Statements
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Filter simulated transfer history and export audit statements in CSV or PDF format.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void downloadCsvStatement()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-xs font-medium text-slate-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download CSV</span>
          </button>
          <button
            type="button"
            onClick={() => user && generatePdfStatement(user.fullName, user.email, transfers)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-white whitespace-nowrap"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Download PDF Statement</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Reference or recipient"
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value);
          }}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="">All statuses</option>
          <option value="sent_to_payout_provider">Sent to payout partner</option>
          <option value="completed">Completed</option>
          <option value="compliance_review">Compliance review</option>
          <option value="refunded">Refunded</option>
          <option value="failed">Failed</option>
        </select>
        <select
          aria-label="Filter by currency"
          value={currencyFilter}
          onChange={(e) => {
            setPage(1);
            setCurrencyFilter(e.target.value);
          }}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="">All currencies</option>
          {currencies.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code}
            </option>
          ))}
        </select>
        <input
          type="date"
          aria-label="From date"
          value={fromDate}
          onChange={(e) => {
            setPage(1);
            setFromDate(e.target.value);
          }}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
        />
        <input
          type="date"
          aria-label="To date"
          value={toDate}
          onChange={(e) => {
            setPage(1);
            setToDate(e.target.value);
          }}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
        />
      </div>

      {/* Results Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="h-48 animate-pulse bg-slate-100" />
        ) : transfers.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm text-slate-600">No transfers match the selected filters.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">Reference</th>
                  <th className="py-3 px-4 font-semibold">Recipient</th>
                  <th className="py-3 px-4 font-semibold text-right">Sent</th>
                  <th className="py-3 px-4 font-semibold text-right">Fee</th>
                  <th className="py-3 px-4 font-semibold text-right">Received</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transfers.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => navigate(`/app/transfers/${t.id}`)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900">
                      {t.reference}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{t.recipientName}</p>
                      <p className="text-xs text-slate-500">
                        {t.sendCurrency} → {t.receiveCurrency}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{t.sendAmountFormatted}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                      {t.totalFeeFormatted}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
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
        )}

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 rounded border border-slate-300 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1 rounded border border-slate-300 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
