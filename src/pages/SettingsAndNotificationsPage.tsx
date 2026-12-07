import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Check, CheckCircle2, Shield } from 'lucide-react';
import { getAllCurrencies } from '../config/platform';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import type { NotificationPreferences, NotificationRecord } from '../shared/types';

export function NotificationsPage() {
  const { navigate } = useAuth();
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [prefs, setPrefs] = useState<NotificationPreferences>({
    emailTransfers: true,
    emailSecurity: true,
    inAppTransfers: true,
    inAppAccount: true,
  });
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [nRes, pRes] = await Promise.all([
        apiRequest<{ notifications: NotificationRecord[] }>('/api/notifications'),
        apiRequest<{ preferences: NotificationPreferences }>('/api/notifications/preferences'),
      ]);
      setNotifications(nRes.notifications);
      setPrefs(pRes.preferences);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const markAllRead = async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    await loadData();
  };

  const togglePref = async (key: keyof NotificationPreferences) => {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    await apiRequest('/api/notifications/preferences', {
      method: 'PATCH',
      body: JSON.stringify(next),
    });
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Notifications
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            In-app transfer lifecycle alerts. Email delivery remains marked unconfigured unless an email provider key is supplied.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void markAllRead()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Check className="h-3.5 w-3.5" />
          <span>Mark all read</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {loading ? (
          <div className="h-32 animate-pulse" />
        ) : notifications.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            <Bell className="h-6 w-6 mx-auto mb-2 text-slate-400" />
            <p>No notifications yet.</p>
          </div>
        ) : (
          notifications.map((n) => (
            <div key={n.id} className={`p-4 flex items-start justify-between gap-4 ${!n.readAt ? 'bg-teal-50/40' : ''}`}>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                <p className="text-xs text-slate-600">{n.body}</p>
                <p className="text-[11px] font-mono text-slate-400">
                  {new Date(n.createdAt).toLocaleString()} · Email status: {n.emailStatus.replace('_', ' ')}
                </p>
              </div>
              {n.transferId && (
                <button
                  type="button"
                  onClick={() => navigate(`/app/transfers/${n.transferId}`)}
                  className="text-xs font-semibold text-teal-700 hover:underline whitespace-nowrap shrink-0"
                >
                  Track transfer
                </button>
              )}
            </div>
          ))
        )}
      </div>

      {/* Preferences */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Notification preferences</h2>
        <div className="space-y-3 text-sm">
          {(
            [
              ['inAppTransfers', 'In-app transfer status updates'],
              ['inAppAccount', 'In-app account and verification alerts'],
              ['emailTransfers', 'Email transfer receipts (requires configured email provider)'],
              ['emailSecurity', 'Email security alerts (requires configured email provider)'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between gap-4 py-1 cursor-pointer">
              <span className="text-slate-700">{label}</span>
              <input
                type="checkbox"
                checked={prefs[key]}
                onChange={() => void togglePref(key)}
                className="h-4 w-4 rounded border-slate-300 text-teal-700"
              />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SettingsPage() {
  const { user, refreshUser, appMode } = useAuth();
  const currencies = getAllCurrencies().filter((c) => c.supportsSend);

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [country, setCountry] = useState(user?.country || 'US');
  const [preferredCurrency, setPreferredCurrency] = useState(user?.preferredCurrency || 'USD');
  const [accountType, setAccountType] = useState<'personal' | 'business'>(
    user?.accountType || 'personal'
  );
  const [mfaEnabled, setMfaEnabled] = useState(Boolean(user?.mfaEnabled));
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    await apiRequest('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ fullName, country, preferredCurrency, accountType }),
    });
    await refreshUser();
    setSavedMsg('Profile preferences updated.');
  };

  const handleToggleMfa = async () => {
    const next = !mfaEnabled;
    setMfaEnabled(next);
    await apiRequest('/api/auth/security/mfa', {
      method: 'POST',
      body: JSON.stringify({ enabled: next }),
    });
    await refreshUser();
  };

  const handleDemoKyc = async () => {
    await apiRequest('/api/auth/security/demo-kyc', { method: 'POST' });
    await refreshUser();
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
          Account &amp; Security Settings
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Manage your profile, account type, and simulated identity verification state.
        </p>
      </div>

      {savedMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" />
          <span>{savedMsg}</span>
        </div>
      )}

      <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Profile details</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full name</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email (read-only)</label>
            <input
              disabled
              value={user?.email || ''}
              className="w-full px-3 py-2 text-sm border border-slate-200 bg-slate-50 text-slate-500 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Country code</label>
            <input
              maxLength={2}
              value={country}
              onChange={(e) => setCountry(e.target.value.toUpperCase())}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Preferred currency</label>
            <select
              value={preferredCurrency}
              onChange={(e) => setPreferredCurrency(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {currencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Account type</label>
            <select
              value={accountType}
              onChange={(e) => setAccountType(e.target.value as 'personal' | 'business')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="personal">Personal</option>
              <option value="business">Business</option>
            </select>
          </div>
        </div>
        <button
          type="submit"
          className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
        >
          Save profile
        </button>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-teal-700" />
          <h2 className="text-sm font-semibold text-slate-900">Security &amp; Verification</h2>
        </div>

        <div className="flex items-center justify-between py-2 border-b border-slate-100">
          <div>
            <p className="text-sm font-medium text-slate-900">Multi-factor authentication (MFA flag)</p>
            <p className="text-xs text-slate-500">Enforces secondary verification challenge when configured</p>
          </div>
          <button
            type="button"
            onClick={() => void handleToggleMfa()}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
              mfaEnabled
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-white border-slate-300 text-slate-700'
            }`}
          >
            {mfaEnabled ? 'MFA Enabled' : 'Enable MFA'}
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2">
          <div>
            <p className="text-sm font-medium text-slate-900">
              Identity verification status:{' '}
              <span className="font-mono text-xs">{user?.verificationStatus}</span>
            </p>
            <p className="text-xs text-slate-500">
              Real KYC/AML verification requires an external provider (Sumsub/Onfido/Persona). Do not upload real identity documents in demo mode.
            </p>
          </div>
          {appMode === 'demo' && user?.verificationStatus !== 'demo_verified' && (
            <button
              type="button"
              onClick={() => void handleDemoKyc()}
              className="px-3.5 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Simulate Demo KYC Check
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
