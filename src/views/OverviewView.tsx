import React, { useState } from 'react';
import { ArrowRight, Cpu, Play, ShieldAlert } from 'lucide-react';
import type {
  InvestigationResult,
  MarketOverviewPayload,
  NewsArticle,
  TickerWithSignal,
  WatchlistItemDoc,
} from '../types/quantiva.ts';
import {
  DataStatusLine,
  EmptyState,
  ErrorBanner,
  Panel,
  RegimeText,
  SentimentText,
  SignalTag,
  TableSkeleton,
  formatPrice,
  formatShortDate,
  formatSignedPct,
} from '../components/ui/Primitives.tsx';

interface OverviewViewProps {
  overview: MarketOverviewPayload | null;
  articles: NewsArticle[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onSelectTicker: (symbol: string) => void;
  onNavigate: (tab: string) => void;
  watchlistItems: WatchlistItemDoc[];
  isAuthenticated: boolean;
  onRunAgentPrompt?: (prompt: string) => void;
  recentInvestigations?: InvestigationResult[];
  onOpenInvestigation?: (inv: InvestigationResult) => void;
}

const QUICK_SCENARIOS = [
  "Investigate how PKR depreciation and rising oil prices could affect Pakistan's stock market. Which sectors should investors monitor?",
  'Why is the KSE-100 moving today and what does PSX breadth show?',
];

export function OverviewView({
  overview,
  articles,
  loading,
  error,
  onRetry,
  onSelectTicker,
  onNavigate,
  watchlistItems,
  isAuthenticated,
  onRunAgentPrompt,
  recentInvestigations = [],
  onOpenInvestigation,
}: OverviewViewProps) {
  const [agentPrompt, setAgentPrompt] = useState(QUICK_SCENARIOS[0]);

  if (error && !overview) {
    return <ErrorBanner message={error} onRetry={onRetry} />;
  }

  if (loading && !overview) {
    return (
      <div className="space-y-6">
        <TableSkeleton rows={4} />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <TableSkeleton rows={6} />
          <TableSkeleton rows={6} />
        </div>
      </div>
    );
  }

  if (!overview) {
    return (
      <EmptyState
        title="Market Overview Unavailable"
        description="Unable to load PSX and macro overview data right now."
        action={
          <button
            type="button"
            onClick={onRetry}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
          >
            Reload Overview
          </button>
        }
      />
    );
  }

  const kse = overview.kse100;
  const watchlistTickers: TickerWithSignal[] = watchlistItems
    .map((item) => overview.universe.find((u) => u.quote.symbol === item.symbol))
    .filter((u): u is TickerWithSignal => Boolean(u));

  const psxSignals = overview.universe.filter((u) => u.quote.exchange === 'PSX');
  const longCount = psxSignals.filter((s) => s.signal.direction === 'LONG').length;
  const shortCount = psxSignals.filter((s) => s.signal.direction === 'SHORT').length;
  const flatCount = psxSignals.filter((s) => s.signal.direction === 'FLAT').length;

  const topSignals = [...psxSignals]
    .sort((a, b) => Math.abs(b.signal.alphaScore) - Math.abs(a.signal.alphaScore))
    .slice(0, 6);

  const usdPkrItem = overview.macroIndicators.items.find(
    (m) => m.id.toLowerCase().includes('pkr') || m.label.toLowerCase().includes('pkr')
  );
  const brentItem = overview.macroIndicators.items.find(
    (m) => m.id.toLowerCase().includes('brent') || m.label.toLowerCase().includes('brent') || m.label.toLowerCase().includes('oil')
  );

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onRetry={onRetry} />}

      {/* Autonomous AI Intelligence Quick-Launch Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-blue-700 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900">
                Quantiva AI Intelligence Agent
              </h2>
              <span className="text-[11px] font-mono text-slate-500">
                Understand Markets. Discover Signals.
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Run a multi-tool Gemini investigation across live PSX quotes, USD/PKR &amp; Brent Crude, news sentiment, and sector impacts.
            </p>
            <div className="mt-3 flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={agentPrompt}
                onChange={(e) => setAgentPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && agentPrompt.trim().length >= 6) {
                    onRunAgentPrompt?.(agentPrompt.trim());
                  }
                }}
                aria-label="Ask Quantiva AI Intelligence Agent"
                placeholder="Ask an equity, macro, or sector investigation question..."
                className="flex-1 px-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              />
              <button
                type="button"
                onClick={() => {
                  if (onRunAgentPrompt) {
                    onRunAgentPrompt(agentPrompt.trim() || QUICK_SCENARIOS[0]);
                  } else {
                    onNavigate('agent');
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                Investigate in AI Intelligence
              </button>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-slate-400">Scenarios:</span>
              {QUICK_SCENARIOS.map((sc, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setAgentPrompt(sc);
                    onRunAgentPrompt?.(sc);
                  }}
                  className="text-[11px] text-blue-700 hover:text-blue-900 bg-blue-50/70 hover:bg-blue-100/70 border border-blue-200/80 rounded px-2 py-0.5 text-left truncate max-w-[360px] transition-colors"
                >
                  {sc}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:w-72 shrink-0 border-t lg:border-t-0 lg:border-l border-slate-100 pt-3 lg:pt-0 lg:pl-4">
            <div className="bg-slate-50 border border-slate-200/80 rounded-md p-2.5">
              <div className="text-[11px] text-slate-500 font-medium">USD / PKR</div>
              <div className="text-sm font-mono font-semibold tabular-nums text-slate-900 mt-1">
                {usdPkrItem?.value || 'Unavailable'}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                {usdPkrItem?.asOf ? formatShortDate(usdPkrItem.asOf) : 'Macro feed'}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200/80 rounded-md p-2.5">
              <div className="text-[11px] text-slate-500 font-medium">Brent Crude</div>
              <div className="text-sm font-mono font-semibold tabular-nums text-slate-900 mt-1">
                {brentItem?.value || 'Unavailable'}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                {brentItem?.asOf ? formatShortDate(brentItem.asOf) : 'Commodity feed'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Agent Investigations Strip */}
      {recentInvestigations.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-slate-900 shrink-0">
              Recent Investigations:
            </span>
            <div className="flex items-center gap-2 overflow-x-auto">
              {recentInvestigations.slice(0, 3).map((inv) => (
                <button
                  key={inv.investigationId}
                  type="button"
                  onClick={() => onOpenInvestigation?.(inv)}
                  className="text-xs text-blue-700 hover:text-blue-900 bg-slate-50 border border-slate-200 rounded px-2.5 py-1 truncate max-w-[260px]"
                >
                  {inv.question}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
          >
            View History
          </button>
        </div>
      )}

      {/* Crisis Mode Alert Strip (only if triggered by real volatility/sentiment conditions) */}
      {overview.marketSentiment.crisisMode && (
        <div className="flex items-start gap-3 px-4 py-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
          <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Crisis Mode Volatility Guard Active:</span>{' '}
            Elevated realized volatility or severe negative geopolitical/macro headline pressure detected in recent trading windows. Position sizing caution advised.
          </div>
        </div>
      )}

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500 font-medium">KSE-100 Index</div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
              {kse?.price !== null && kse?.price !== undefined
                ? kse.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                : 'Unavailable'}
            </span>
            <span
              className={`text-xs font-mono font-medium tabular-nums ${
                (kse?.changePercent ?? 0) >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {formatSignedPct(kse?.changePercent)}
            </span>
          </div>
          <div className="mt-2">
            <DataStatusLine
              status={kse?.dataStatus || 'UNAVAILABLE'}
              source={kse?.source || 'Yahoo Finance'}
              asOf={kse?.asOf || null}
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500 font-medium">PSX Market Session</div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-lg font-semibold text-slate-900">
              {overview.marketStatus.statusLabel}
            </span>
            <span className="text-xs font-mono text-slate-600 tabular-nums">
              {overview.marketStatus.karachiTime}
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Breadth: {overview.breadth.advancers} Adv · {overview.breadth.decliners} Dec ·{' '}
            {overview.breadth.unchanged} Flat
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500 font-medium">Regime & News Sentiment</div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-lg font-semibold text-slate-900">
              <RegimeText regime={overview.dominantRegime} />
            </span>
            <span className="text-xs font-mono tabular-nums">
              <SentimentText
                sentiment={overview.marketSentiment.label}
                score={overview.marketSentiment.score}
              />
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Scored across {overview.marketSentiment.articleCount} verified RSS headlines
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500 font-medium">Signal Distribution (PSX)</div>
          <div className="mt-1.5 flex items-center gap-3 text-sm font-mono tabular-nums">
            <span className="text-emerald-700 font-semibold">{longCount} LONG</span>
            <span className="text-slate-300">/</span>
            <span className="text-red-700 font-semibold">{shortCount} SHORT</span>
            <span className="text-slate-300">/</span>
            <span className="text-slate-600 font-semibold">{flatCount} FLAT</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 truncate" title={overview.modelStatus.activeEngine}>
            {overview.modelStatus.bilstmConnected ? 'BiLSTM + Fusion Active' : 'Quant Baseline (BiLSTM Offline)'}
          </div>
        </div>
      </div>

      {/* Main Split: Top Alpha Signals & Personal Watchlist */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Panel
          className="xl:col-span-2"
          title="Active Directional Signals"
          subtitle="Ranked by absolute alpha score (-1.00 to +1.00) · Click a ticker for full technical and sentiment dossier"
          action={
            <button
              type="button"
              onClick={() => onNavigate('screener')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              Open Screener <ArrowRight className="w-3.5 h-3.5" />
            </button>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Ticker</th>
                  <th className="py-2 px-3 font-medium text-right">Price</th>
                  <th className="py-2 px-3 font-medium text-right">1D %</th>
                  <th className="py-2 px-3 font-medium">Signal</th>
                  <th className="py-2 px-3 font-medium text-right">Alpha</th>
                  <th className="py-2 px-3 font-medium text-right">Conf.</th>
                  <th className="py-2 pl-3 font-medium">Regime & Primary Driver</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {topSignals.map(({ quote, signal }) => (
                  <tr
                    key={quote.symbol}
                    onClick={() => onSelectTicker(quote.symbol)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 pr-3">
                      <div className="font-mono font-semibold text-slate-900">
                        {quote.symbol}
                      </div>
                      <div className="text-slate-500 truncate max-w-[160px]">{quote.name}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                      {formatPrice(quote.price, quote.currency)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                        (quote.changePercent ?? 0) >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatSignedPct(quote.changePercent)}
                    </td>
                    <td className="py-2.5 px-3">
                      <SignalTag direction={signal.direction} />
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {signal.alphaScore >= 0 ? '+' : ''}
                      {signal.alphaScore.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {Math.round(signal.confidence * 100)}%
                    </td>
                    <td className="py-2.5 pl-3 text-slate-600 max-w-[240px]">
                      <div className="font-medium text-slate-800">{signal.regime}</div>
                      <div className="truncate text-slate-500">
                        {signal.contributingFactors[0] || 'Quantitative baseline'}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel
          title="Personal Watchlist"
          subtitle={
            isAuthenticated
              ? `${watchlistTickers.length} tracked equity${watchlistTickers.length === 1 ? '' : 's'}`
              : 'Sign in to sync personal watchlists'
          }
          action={
            <button
              type="button"
              onClick={() => onNavigate('watchlist')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              Manage
            </button>
          }
        >
          {!isAuthenticated ? (
            <EmptyState
              title="Account Required"
              description="Sign in with your Google account to save PSX tickers and sync personal alerts securely."
            />
          ) : watchlistTickers.length === 0 ? (
            <EmptyState
              title="No Tracked Tickers"
              description="Add a PSX equity from Markets to track its live alpha signal and sentiment here."
              action={
                <button
                  type="button"
                  onClick={() => onNavigate('markets')}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded hover:bg-blue-800"
                >
                  Browse PSX Markets
                </button>
              }
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {watchlistTickers.map(({ quote, signal }) => (
                <button
                  key={quote.symbol}
                  type="button"
                  onClick={() => onSelectTicker(quote.symbol)}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 rounded px-1 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-xs text-slate-900">
                        {quote.symbol}
                      </span>
                      <SignalTag direction={signal.direction} />
                    </div>
                    <div className="text-xs text-slate-500 truncate mt-0.5">{quote.name}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-xs font-medium tabular-nums text-slate-900">
                      {formatPrice(quote.price, quote.currency)}
                    </div>
                    <div
                      className={`font-mono text-xs tabular-nums ${
                        (quote.changePercent ?? 0) >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatSignedPct(quote.changePercent)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </Panel>
      </div>

      {/* Movers, Sector Performance & Intelligence Headlines */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Panel title="Sector Performance (PSX)" subtitle="Equal-weighted daily change across covered constituents">
          <div className="space-y-2.5">
            {overview.sectorPerformance.map((sec) => (
              <div
                key={sec.sector}
                className="flex items-center justify-between gap-2 text-xs py-1 border-b border-slate-100 last:border-0"
              >
                <span className="text-slate-700 font-medium truncate">
                  {sec.sector} <span className="text-slate-400">({sec.tickerCount})</span>
                </span>
                <span
                  className={`font-mono tabular-nums font-medium ${
                    sec.avgChangePercent === null
                      ? 'text-slate-400'
                      : sec.avgChangePercent >= 0
                        ? 'text-emerald-700'
                        : 'text-red-700'
                  }`}
                >
                  {formatSignedPct(sec.avgChangePercent)}
                </span>
              </div>
            ))}
          </div>
          {overview.macroIndicators.items.length > 0 && (
            <div className="mt-5 pt-4 border-t border-slate-100">
              <div className="text-xs font-semibold text-slate-900 mb-2">Macro & FX Benchmarks</div>
              <div className="space-y-2">
                {overview.macroIndicators.items.map((item) => (
                  <div key={item.id} className="flex items-center justify-between text-xs">
                    <span className="text-slate-600">{item.label}</span>
                    <span className="font-mono tabular-nums text-slate-900 font-medium">
                      {item.value}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-slate-500 mt-2">{overview.macroIndicators.note}</p>
            </div>
          )}
        </Panel>

        <Panel title="Top Gainers & Losers" subtitle="PSX universe daily performance">
          <div className="space-y-4">
            <div>
              <div className="text-xs font-medium text-emerald-800 mb-2">Top Gainers</div>
              {overview.topGainers.length === 0 ? (
                <p className="text-xs text-slate-500">No gainers available.</p>
              ) : (
                <div className="space-y-1.5">
                  {overview.topGainers.map(({ quote }) => (
                    <button
                      key={quote.symbol}
                      type="button"
                      onClick={() => onSelectTicker(quote.symbol)}
                      className="w-full flex items-center justify-between text-xs py-1 hover:bg-slate-50 rounded px-1 text-left"
                    >
                      <span className="font-mono font-medium text-slate-900">{quote.symbol}</span>
                      <span className="font-mono tabular-nums text-emerald-700">
                        {formatSignedPct(quote.changePercent)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="pt-3 border-t border-slate-100">
              <div className="text-xs font-medium text-red-800 mb-2">Top Losers</div>
              {overview.topLosers.length === 0 ? (
                <p className="text-xs text-slate-500">No losers available.</p>
              ) : (
                <div className="space-y-1.5">
                  {overview.topLosers.map(({ quote }) => (
                    <button
                      key={quote.symbol}
                      type="button"
                      onClick={() => onSelectTicker(quote.symbol)}
                      className="w-full flex items-center justify-between text-xs py-1 hover:bg-slate-50 rounded px-1 text-left"
                    >
                      <span className="font-mono font-medium text-slate-900">{quote.symbol}</span>
                      <span className="font-mono tabular-nums text-red-700">
                        {formatSignedPct(quote.changePercent)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Panel>

        <Panel
          title="High-Impact Intelligence"
          subtitle="Ranked from live RSS financial and geopolitical feeds"
          action={
            <button
              type="button"
              onClick={() => onNavigate('feed')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              All News
            </button>
          }
        >
          {articles.length === 0 ? (
            <EmptyState
              title="No Headlines Loaded"
              description="External RSS feeds did not return articles yet. Click retry to refresh."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {articles.slice(0, 5).map((art) => (
                <a
                  key={art.id}
                  href={art.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block py-2.5 first:pt-0 last:pb-0 hover:bg-slate-50 rounded px-1 transition-colors"
                >
                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                    <span className="font-medium text-slate-700">{art.source}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatShortDate(art.publishedAt)}</span>
                    <span aria-hidden="true">·</span>
                    <SentimentText sentiment={art.sentiment} />
                  </div>
                  <div className="text-xs font-medium text-slate-900 mt-1 line-clamp-2 leading-snug">
                    {art.title}
                  </div>
                </a>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
