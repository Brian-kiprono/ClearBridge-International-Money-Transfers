import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Lock, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { StatusIndicator } from '../components/StatusBadge';
import type { AuditLogRecord, ProviderHealthStatus, TransferStatus } from '../shared/types';

interface AdminOverview {
  counts: {
    totalUsers: number;
    totalTransfers: number;
    pendingTransfers: number;
    failedTransfers: number;
    completedTransfers: number;
  };
  reconciliation: Array<{
    currency: string;
    totalDebitsMinor: number;
    totalCreditsMinor: number;
    balanced: boolean;
  }>;
  providers: ProviderHealthStatus[];
  auditLogs: AuditLogRecord[];
}

export function AdminPage() {
  const { user, claimAdmin, login, navigate } = useAuth();
  const [bootstrap, setBootstrap] = useState<{
    adminExists: boolean;
    requiresPasscodeEnv: boolean;
  } | null>(null);

  // First-run admin claim / login state
  const [claimEmail, setClaimEmail] = useState('admin@clearbridge.example');
  const [claimName, setClaimName] = useState('Platform Administrator');
  const [claimPassword, setClaimPassword] = useState('');
  const [claimPasscode, setClaimPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<'overview' | 'users' | 'transfers' | 'config'>('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [usersList, setUsersList] = useState<Array<Record<string, unknown>>>([]);
  const [transfersList, setTransfersList] = useState<Array<Record<string, unknown>>>([]);
  const [pricingRules, setPricingRules] = useState<Array<Record<string, unknown>>>([]);
  const [corridors, setCorridors] = useState<Array<Record<string, unknown>>>([]);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const isAdmin = user && ['admin', 'compliance', 'support'].includes(user.role);

  useEffect(() => {
    apiRequest<{ adminExists: boolean; requiresPasscodeEnv: boolean }>('/api/auth/admin-bootstrap-status')
      .then(setBootstrap)
      .catch(() => {});
  }, [user]);

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    const [ov, us, tr, cfg] = await Promise.all([
      apiRequest<AdminOverview>('/api/admin/overview'),
      apiRequest<{ users: Array<Record<string, unknown>> }>('/api/admin/users'),
      apiRequest<{ transfers: Array<Record<string, unknown>> }>('/api/admin/transfers'),
      apiRequest<{
        pricingRules: Array<Record<string, unknown>>;
        corridors: Array<Record<string, unknown>>;
      }>('/api/admin/config'),
    ]);
    setOverview(ov);
    setUsersList(us.users);
    setTransfersList(tr.transfers);
    setPricingRules(cfg.pricingRules);
    setCorridors(cfg.corridors);
  }, [isAdmin]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      await claimAdmin({
        email: claimEmail,
        fullName: claimName,
        password: claimPassword,
        passcode: claimPasscode || undefined,
      });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to claim admin account');
    }
  };

  const handleAdminSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      await login(claimEmail, claimPassword);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin sign-in failed');
    }
  };

  const handleUserStatus = async (userId: string, accountStatus: 'active' | 'restricted' | 'suspended') => {
    setActionMsg(null);
    await apiRequest(`/api/admin/users/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ accountStatus, reason: `Updated to ${accountStatus} via Admin Console` }),
    });
    setActionMsg(`User ${userId.slice(0, 8)} status updated to ${accountStatus}.`);
    await loadAdminData();
  };

  const handleTransferDecision = async (transferId: string, decision: 'completed' | 'failed') => {
    setActionMsg(null);
    await apiRequest(`/api/admin/transfers/${transferId}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, note: `Reviewed by admin (${decision})` }),
    });
    setActionMsg(`Transfer marked ${decision}.`);
    await loadAdminData();
  };

  const handleToggleCorridor = async (c: Record<string, unknown>) => {
    await apiRequest(`/api/admin/corridors/${c.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        active: !Boolean(c.active),
        minSendMinor: Number(c.min_send_minor),
        maxSendMinor: Number(c.max_send_minor),
      }),
    });
    await loadAdminData();
  };

  // Gate view for unauthenticated or non-admin users
  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-12">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm space-y-5">
          <div className="flex items-center gap-2 text-slate-900">
            <Lock className="h-5 w-5 text-teal-700" />
            <h1 className="font-display text-xl font-bold">
              {bootstrap && !bootstrap.adminExists
                ? 'First-Run Administrator Setup'
                : 'Administrator Console Sign-In'}
            </h1>
          </div>

          {user && !isAdmin && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Signed in as customer <strong>{user.email}</strong>. Role-based access control prevents standard customer accounts from opening admin operations.
            </div>
          )}

          {authError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {authError}
            </div>
          )}

          {bootstrap && !bootstrap.adminExists ? (
            <form onSubmit={handleClaimAdmin} className="space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                No administrator account has been claimed yet. Choose a dedicated administrator email and password below to initialize server-controlled admin access.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Admin full name</label>
                <input
                  required
                  value={claimName}
                  onChange={(e) => setClaimName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Admin email</label>
                <input
                  required
                  type="email"
                  value={claimEmail}
                  onChange={(e) => setClaimEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Admin password</label>
                <input
                  required
                  type="password"
                  value={claimPassword}
                  onChange={(e) => setClaimPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  placeholder="Min 10 chars, 1 uppercase, 1 number"
                />
              </div>
              {bootstrap.requiresPasscodeEnv && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Environment Admin Passcode (ADMIN_PASSCODE)
                  </label>
                  <input
                    required
                    type="password"
                    value={claimPasscode}
                    onChange={(e) => setClaimPasscode(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              )}
              <button
                type="submit"
                className="w-full py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
              >
                Claim administrator account
              </button>
            </form>
          ) : (
            <form onSubmit={handleAdminSignIn} className="space-y-4">
              <p className="text-xs text-slate-600">
                Sign in with an administrator account to access ledger reconciliation, user governance, and pricing rules.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Admin email</label>
                <input
                  required
                  type="email"
                  value={claimEmail}
                  onChange={(e) => setClaimEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                <input
                  required
                  type="password"
                  value={claimPassword}
                  onChange={(e) => setClaimPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
              >
                Sign in to Admin Console
              </button>
            </form>
          )}

          <button
            type="button"
            onClick={() => navigate(user ? '/app' : '/')}
            className="w-full text-center text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            Return to {user ? 'Customer Workspace' : 'Homepage'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-slate-900 text-white border-b border-slate-800 px-4 sm:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <span className="font-display font-bold text-lg">ClearBridge Admin</span>
          <span className="text-xs text-slate-400">Role: {user.role}</span>
        </div>
        <button
          type="button"
          onClick={() => navigate('/app')}
          className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium"
        >
          Customer workspace
        </button>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-8 py-8 space-y-6">
        <div className="flex flex-wrap gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          {(
            [
              ['overview', 'Overview & Reconciliation'],
              ['users', 'Users'],
              ['transfers', 'Transfers & Compliance'],
              ['config', 'Pricing & Corridors'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                tab === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {actionMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
            {actionMsg}
          </div>
        )}

        {tab === 'overview' && overview && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-5 bg-white border border-slate-200 rounded-xl">
                <p className="text-xs text-slate-500">Registered accounts</p>
                <p className="font-mono tabular-nums text-2xl font-bold mt-1">{overview.counts.totalUsers}</p>
              </div>
              <div className="p-5 bg-white border border-slate-200 rounded-xl">
                <p className="text-xs text-slate-500">Total transfers</p>
                <p className="font-mono tabular-nums text-2xl font-bold mt-1">{overview.counts.totalTransfers}</p>
              </div>
              <div className="p-5 bg-white border border-slate-200 rounded-xl">
                <p className="text-xs text-slate-500">Pending settlement</p>
                <p className="font-mono tabular-nums text-2xl font-bold mt-1">{overview.counts.pendingTransfers}</p>
              </div>
              <div className="p-5 bg-white border border-slate-200 rounded-xl">
                <p className="text-xs text-slate-500">Failed transfers</p>
                <p className="font-mono tabular-nums text-2xl font-bold mt-1">{overview.counts.failedTransfers}</p>
              </div>
            </div>

            {/* Global Double-Entry Reconciliation */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900">Double-entry ledger reconciliation</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Currency</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Total Debits (minor)</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Total Credits (minor)</th>
                      <th className="py-2.5 px-4 font-semibold">Integrity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {overview.reconciliation.map((r) => (
                      <tr key={r.currency}>
                        <td className="py-2.5 px-4 font-mono font-semibold">{r.currency}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">{r.totalDebitsMinor}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">{r.totalCreditsMinor}</td>
                        <td className="py-2.5 px-4">
                          {r.balanced ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Balanced
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                              <ShieldAlert className="h-3.5 w-3.5" /> Variance detected
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Provider Health */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900">Provider adapters &amp; integration status</h2>
              </div>
              <div className="divide-y divide-slate-100">
                {overview.providers.map((p) => (
                  <div key={p.category} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900 capitalize">{p.category.replace('_', ' ')}</p>
                      <p className="text-slate-600">{p.description}</p>
                    </div>
                    <span className="font-mono text-slate-700 shrink-0">
                      {p.activeAdapter} ({p.mode})
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Audit Logs */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900">Privileged audit trail</h2>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {overview.auditLogs.length === 0 ? (
                  <p className="p-5 text-slate-500">No privileged audit events recorded yet.</p>
                ) : (
                  overview.auditLogs.map((a) => (
                    <div key={a.id} className="px-5 py-3 flex flex-wrap justify-between gap-2">
                      <div>
                        <span className="font-mono font-semibold text-slate-900">{a.action}</span>{' '}
                        <span className="text-slate-500">by {a.actorEmail}</span>
                      </div>
                      <span className="font-mono text-slate-400">{new Date(a.createdAt).toLocaleString()}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'users' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">User</th>
                  <th className="py-3 px-4 font-semibold">Role</th>
                  <th className="py-3 px-4 font-semibold">Verification</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usersList.map((u) => (
                  <tr key={String(u.id)}>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{String(u.full_name)}</p>
                      <p className="text-slate-500">{String(u.email)}</p>
                    </td>
                    <td className="py-3 px-4 font-mono">{String(u.role)}</td>
                    <td className="py-3 px-4 font-mono">{String(u.verification_status)}</td>
                    <td className="py-3 px-4 font-semibold">{String(u.account_status)}</td>
                    <td className="py-3 px-4 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => void handleUserStatus(String(u.id), 'active')}
                        className="px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-50"
                      >
                        Activate
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleUserStatus(String(u.id), 'restricted')}
                        className="px-2.5 py-1 rounded border border-amber-300 text-amber-800 hover:bg-amber-50"
                      >
                        Restrict
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'transfers' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">Reference</th>
                  <th className="py-3 px-4 font-semibold">Sender</th>
                  <th className="py-3 px-4 font-semibold">Recipient</th>
                  <th className="py-3 px-4 font-semibold text-right">Amount</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transfersList.map((t) => (
                  <tr key={String(t.id)}>
                    <td className="py-3 px-4 font-mono font-semibold">{String(t.reference)}</td>
                    <td className="py-3 px-4">{String(t.user_email)}</td>
                    <td className="py-3 px-4">{String(t.recipient_name)}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {String(t.sendAmountFormatted)} → {String(t.receiveAmountFormatted)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusIndicator status={t.status as TransferStatus} />
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      {t.status !== 'completed' && (
                        <button
                          type="button"
                          onClick={() => void handleTransferDecision(String(t.id), 'completed')}
                          className="px-2.5 py-1 rounded bg-teal-700 text-white font-medium"
                        >
                          Mark settled
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'config' && (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
              <div className="px-5 py-3 border-b border-slate-200 font-semibold text-sm">
                Server pricing rules
              </div>
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4">Funding Method</th>
                    <th className="py-2.5 px-4 text-right">Fixed (USD)</th>
                    <th className="py-2.5 px-4 text-right">Rail BPS</th>
                    <th className="py-2.5 px-4">Delivery Estimate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pricingRules.map((p) => (
                    <tr key={String(p.id)}>
                      <td className="py-2.5 px-4 font-semibold">{String(p.funding_method)}</td>
                      <td className="py-2.5 px-4 text-right font-mono">${String(p.fixed_fee_usd)}</td>
                      <td className="py-2.5 px-4 text-right font-mono">{String(p.percentage_fee_bps)} bps</td>
                      <td className="py-2.5 px-4">{String(p.estimated_delivery)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
              <div className="px-5 py-3 border-b border-slate-200 font-semibold text-sm">
                Configured corridors
              </div>
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4">Corridor</th>
                    <th className="py-2.5 px-4">Adapter</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Toggle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {corridors.map((c) => (
                    <tr key={String(c.id)}>
                      <td className="py-2.5 px-4 font-mono font-semibold">
                        {String(c.source_currency)} → {String(c.destination_currency)} ({String(c.destination_country_code)})
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600">{String(c.payout_provider)}</td>
                      <td className="py-2.5 px-4">{c.active ? 'Enabled' : 'Paused'}</td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => void handleToggleCorridor(c)}
                          className="px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-50"
                        >
                          {c.active ? 'Pause' : 'Enable'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
