import React, { useEffect, useState } from 'react';
import { Check, Save } from 'lucide-react';
import { TIER_ENTITLEMENTS } from '../lib/validation.ts';
import type {
  TierEntitlements,
  UserPreferencesDoc,
  UserProfileDoc,
} from '../types/quantiva.ts';
import { EmptyState, ErrorBanner, Panel } from '../components/ui/Primitives.tsx';

interface SettingsViewProps {
  isAuthenticated: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  profile: UserProfileDoc | null;
  preferences: UserPreferencesDoc | null;
  entitlements: TierEntitlements;
  onUpdatePreferences: (input: {
    defaultCurrency: 'PKR' | 'USD';
    defaultExchange: 'PSX' | 'GLOBAL';
    emailAlertsEnabled: boolean;
    crisisAlertsEnabled: boolean;
  }) => Promise<void>;
}

export function SettingsView({
  isAuthenticated,
  onSignIn,
  onSignOut,
  profile,
  preferences,
  entitlements,
  onUpdatePreferences,
}: SettingsViewProps) {
  const [defaultCurrency, setDefaultCurrency] = useState<'PKR' | 'USD'>('PKR');
  const [defaultExchange, setDefaultExchange] = useState<'PSX' | 'GLOBAL'>('PSX');
  const [emailAlertsEnabled, setEmailAlertsEnabled] = useState(false);
  const [crisisAlertsEnabled, setCrisisAlertsEnabled] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (preferences) {
      setDefaultCurrency(preferences.defaultCurrency);
      setDefaultExchange(preferences.defaultExchange);
      setEmailAlertsEnabled(preferences.emailAlertsEnabled);
      setCrisisAlertsEnabled(preferences.crisisAlertsEnabled);
    }
  }, [preferences]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaved(false);
    setBusy(true);
    try {
      await onUpdatePreferences({
        defaultCurrency,
        defaultExchange,
        emailAlertsEnabled,
        crisisAlertsEnabled,
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save preferences.');
    } finally {
      setBusy(false);
    }
  };

  const tiers = [TIER_ENTITLEMENTS.free, TIER_ENTITLEMENTS.plus, TIER_ENTITLEMENTS.premium];

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} />}
      {saved && (
        <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800">
          Workspace preferences saved.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel title="Account & Authentication" subtitle="Secured via Firebase Auth and strict per-user Firestore rules">
          {!isAuthenticated || !profile ? (
            <EmptyState
              title="Not Signed In"
              description="Sign in with Google to synchronize watchlists, alerts, paper portfolios, and workspace settings."
              action={
                <button
                  type="button"
                  onClick={onSignIn}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
                >
                  Sign In with Google
                </button>
              }
            />
          ) : (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 py-2 border-b border-slate-100">
                <div>
                  <span className="text-slate-500">Analyst Name</span>
                  <div className="font-semibold text-slate-900 mt-0.5">{profile.displayName}</div>
                </div>
                <div>
                  <span className="text-slate-500">Email</span>
                  <div className="font-mono text-slate-900 mt-0.5 truncate">{profile.email}</div>
                </div>
                <div>
                  <span className="text-slate-500">Active Subscription Tier</span>
                  <div className="font-semibold text-blue-700 mt-0.5">
                    {entitlements.label} (${entitlements.priceMonthlyUsd}/mo)
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Access Role</span>
                  <div className="font-mono text-slate-900 mt-0.5">{profile.role}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                Sign Out
              </button>
            </div>
          )}
        </Panel>

        <Panel title="Terminal Preferences" subtitle="Persisted across sessions in your private profile">
          {!isAuthenticated ? (
            <EmptyState
              title="Sign In to Edit Preferences"
              description="Default currency, exchange focus, and alert channel settings are stored per account."
            />
          ) : (
            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Default Currency</label>
                  <select
                    value={defaultCurrency}
                    onChange={(e) => setDefaultCurrency(e.target.value as 'PKR' | 'USD')}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white font-mono"
                  >
                    <option value="PKR">PKR (Pakistan Rupee)</option>
                    <option value="USD">USD (US Dollar)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Primary Market</label>
                  <select
                    value={defaultExchange}
                    onChange={(e) => setDefaultExchange(e.target.value as 'PSX' | 'GLOBAL')}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white"
                  >
                    <option value="PSX">Pakistan Stock Exchange (PSX)</option>
                    <option value="GLOBAL">Global Benchmarks</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={emailAlertsEnabled}
                    onChange={(e) => setEmailAlertsEnabled(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  Enable email alert delivery (requires Plus tier &amp; configured SMTP relay)
                </label>
                <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={crisisAlertsEnabled}
                    onChange={(e) => setCrisisAlertsEnabled(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  Highlight Crisis Mode volatility warnings across Overview &amp; Signals
                </label>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {busy ? 'Saving...' : 'Save Preferences'}
              </button>
            </form>
          )}
        </Panel>
      </div>

      <Panel
        title="Subscription Entitlements Architecture"
        subtitle="Tier limits are enforced by Firestore Security Rules and entitlement guards. Billing checkout is not simulated; server-side webhook integration is required for paid upgrades."
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          {tiers.map((t) => {
            const isCurrent = entitlements.tier === t.tier;
            return (
              <div
                key={t.tier}
                className={`p-4 rounded-lg border ${
                  isCurrent ? 'border-blue-600 bg-blue-50/30' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-semibold text-slate-900">{t.label}</span>
                  <span className="font-mono font-bold text-slate-900">
                    ${t.priceMonthlyUsd}/mo
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {t.tier === 'free'
                    ? 'For individual market observation'
                    : t.tier === 'plus'
                      ? 'For active PSX analysts & paper desks'
                      : 'For institutional & multi-market intelligence'}
                </div>

                <ul className="mt-4 space-y-2 text-slate-700">
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>
                      {t.maxWatchlistTickers >= 1000
                        ? 'Unlimited watchlist tickers'
                        : `${t.maxWatchlistTickers} tracked ticker${
                            t.maxWatchlistTickers === 1 ? '' : 's'
                          }`}
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>{t.historyDaysLimit}-day historical analysis window</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>
                      {t.allowPaperTrading
                        ? 'Paper trading, CSV exports & PDF briefs'
                        : 'Basic directional signals & intelligence feed'}
                    </span>
                  </li>
                  {t.tier === 'premium' && (
                    <>
                      <li className="flex items-center gap-2">
                        <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span>AI Financial Assistant &amp; Crisis Mode alerts</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span>Walk-forward neural validation &amp; global coverage</span>
                      </li>
                    </>
                  )}
                </ul>

                <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] font-medium text-slate-500">
                  {isCurrent ? 'Current Active Tier' : 'Provisioned via Server Billing Webhook'}
                </div>
              </div>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}
