import React, { useState } from 'react';
import { Bell, Plus, Trash2 } from 'lucide-react';
import type {
  AlertDoc,
  TickerWithSignal,
  TierEntitlements,
  WatchlistItemDoc,
} from '../types/quantiva.ts';
import {
  EmptyState,
  ErrorBanner,
  Panel,
  RegimeText,
  SentimentText,
  SignalTag,
  formatPrice,
  formatSignedPct,
} from '../components/ui/Primitives.tsx';

interface WatchlistViewProps {
  isAuthenticated: boolean;
  onSignIn: () => void;
  entitlements: TierEntitlements;
  universe: TickerWithSignal[];
  watchlistItems: WatchlistItemDoc[];
  alerts: AlertDoc[];
  onAddTicker: (input: {
    symbol: string;
    exchange: 'PSX' | 'GLOBAL';
    companyName: string;
  }) => Promise<void>;
  onRemoveTicker: (symbol: string) => Promise<void>;
  onCreateAlert: (input: {
    symbol: string;
    conditionType: AlertDoc['conditionType'];
    threshold: number;
    channel: AlertDoc['channel'];
  }) => Promise<void>;
  onArchiveAlert: (alertId: string) => Promise<void>;
  onSelectTicker: (symbol: string) => void;
}

export function WatchlistView({
  isAuthenticated,
  onSignIn,
  entitlements,
  universe,
  watchlistItems,
  alerts,
  onAddTicker,
  onRemoveTicker,
  onCreateAlert,
  onArchiveAlert,
  onSelectTicker,
}: WatchlistViewProps) {
  const [selectedAddSymbol, setSelectedAddSymbol] = useState(
    universe[0]?.quote.symbol || 'OGDC.KA'
  );
  const [alertSymbol, setAlertSymbol] = useState(universe[0]?.quote.symbol || 'OGDC.KA');
  const [conditionType, setConditionType] = useState<AlertDoc['conditionType']>('PRICE_ABOVE');
  const [threshold, setThreshold] = useState('200');
  const [channel, setChannel] = useState<AlertDoc['channel']>('IN_APP');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!isAuthenticated) {
    return (
      <Panel title="Personal Watchlist & Alerts">
        <EmptyState
          title="Sign In Required"
          description="Watchlists and personalized market alerts are isolated per user account via Firestore Security Rules. Sign in to manage your tracked tickers."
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
      </Panel>
    );
  }

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const found = universe.find((u) => u.quote.symbol === selectedAddSymbol);
    if (!found) {
      setErrorMsg('Selected ticker not found in universe.');
      return;
    }
    setBusy(true);
    try {
      await onAddTicker({
        symbol: found.quote.symbol,
        exchange: found.quote.exchange,
        companyName: found.quote.name,
      });
      setSuccessMsg(`${found.quote.symbol} added to your watchlist.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add ticker.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const numThreshold = Number(threshold);
    if (!Number.isFinite(numThreshold)) {
      setErrorMsg('Threshold must be a valid finite number.');
      return;
    }
    setBusy(true);
    try {
      await onCreateAlert({
        symbol: alertSymbol,
        conditionType,
        threshold: numThreshold,
        channel,
      });
      setSuccessMsg(`Alert created for ${alertSymbol}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create alert.');
    } finally {
      setBusy(false);
    }
  };

  const activeAlerts = alerts.filter((a) => a.status !== 'ARCHIVED');

  return (
    <div className="space-y-6">
      {errorMsg && <ErrorBanner message={errorMsg} />}
      {successMsg && (
        <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800">
          {successMsg}
        </div>
      )}

      <Panel
        title="Personal Watchlist"
        subtitle={`Plan capacity: ${watchlistItems.length} / ${
          entitlements.maxWatchlistTickers >= 1000
            ? 'Unlimited'
            : entitlements.maxWatchlistTickers
        } ticker${entitlements.maxWatchlistTickers === 1 ? '' : 's'} (${entitlements.label} tier)`}
        action={
          <form onSubmit={handleAdd} className="flex items-center gap-2">
            <select
              value={selectedAddSymbol}
              onChange={(e) => setSelectedAddSymbol(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white font-mono"
            >
              {universe.map(({ quote }) => (
                <option key={quote.symbol} value={quote.symbol}>
                  {quote.symbol} — {quote.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Add Ticker
            </button>
          </form>
        }
      >
        {watchlistItems.length === 0 ? (
          <EmptyState
            title="Your Watchlist Is Empty"
            description="Select a PSX equity above to start tracking real-time delayed pricing, AI directional signals, and geopolitical sentiment."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Ticker</th>
                  <th className="py-2 px-3 font-medium text-right">Last Price</th>
                  <th className="py-2 px-3 font-medium text-right">Daily Change</th>
                  <th className="py-2 px-3 font-medium">Alpha Signal</th>
                  <th className="py-2 px-3 font-medium">Sentiment</th>
                  <th className="py-2 px-3 font-medium">Regime</th>
                  <th className="py-2 pl-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {watchlistItems.map((item) => {
                  const live = universe.find((u) => u.quote.symbol === item.symbol);
                  return (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td
                        onClick={() => onSelectTicker(item.symbol)}
                        className="py-2.5 pr-3 cursor-pointer"
                      >
                        <div className="font-mono font-semibold text-blue-700 hover:underline">
                          {item.symbol}
                        </div>
                        <div className="text-slate-500">{item.companyName}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {live ? formatPrice(live.quote.price, live.quote.currency) : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                          (live?.quote.changePercent ?? 0) >= 0
                            ? 'text-emerald-700'
                            : 'text-red-700'
                        }`}
                      >
                        {live ? formatSignedPct(live.quote.changePercent) : '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        {live ? <SignalTag direction={live.signal.direction} /> : '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        {live ? (
                          <SentimentText
                            sentiment={live.signal.sentiment}
                            score={live.signal.sentimentScore}
                          />
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {live ? <RegimeText regime={live.signal.regime} /> : '—'}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => onRemoveTicker(item.symbol)}
                          aria-label={`Remove ${item.symbol}`}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel
        title="Personalized Market & Crisis Alerts"
        subtitle="Persist price threshold, alpha signal reversal, and Crisis Mode alert rules"
      >
        <form
          onSubmit={handleCreateAlert}
          className="grid grid-cols-1 sm:grid-cols-5 gap-3 pb-5 mb-5 border-b border-slate-100"
        >
          <select
            value={alertSymbol}
            onChange={(e) => setAlertSymbol(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-white font-mono"
          >
            {universe.map(({ quote }) => (
              <option key={quote.symbol} value={quote.symbol}>
                {quote.symbol}
              </option>
            ))}
          </select>

          <select
            value={conditionType}
            onChange={(e) => setConditionType(e.target.value as AlertDoc['conditionType'])}
            className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-white"
          >
            <option value="PRICE_ABOVE">Price Above</option>
            <option value="PRICE_BELOW">Price Below</option>
            <option value="ALPHA_LONG">Alpha &ge; Threshold</option>
            <option value="ALPHA_SHORT">Alpha &le; Threshold</option>
            <option value="CRISIS_MODE">Crisis Mode Triggered</option>
          </select>

          <input
            type="number"
            step="0.01"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            placeholder="Threshold"
            className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-white font-mono"
          />

          <select
            value={channel}
            onChange={(e) => setChannel(e.target.value as AlertDoc['channel'])}
            className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-white"
          >
            <option value="IN_APP">In-App Alert</option>
            <option value="EMAIL">
              Email {entitlements.allowEmailAlerts ? '' : '(Plus Tier)'}
            </option>
          </select>

          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50"
          >
            <Bell className="w-3.5 h-3.5" /> Create Alert
          </button>
        </form>

        {activeAlerts.length === 0 ? (
          <EmptyState
            title="No Active Alert Rules"
            description="Configure a price or Quantiva signal alert above to track key thresholds."
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {activeAlerts.map((al) => (
              <div
                key={al.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono font-semibold text-slate-900">{al.symbol}</span>
                  <span className="text-slate-600">{al.conditionType.replace('_', ' ')}</span>
                  <span className="font-mono tabular-nums text-slate-900">{al.threshold}</span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-500">{al.channel}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onArchiveAlert(al.id)}
                  className="text-xs text-slate-500 hover:text-red-700 font-medium"
                >
                  Archive
                </button>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
