import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  Search,
} from 'lucide-react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fetchTickerDetail, type TickerDetailResponse } from '../lib/api.ts';
import type { ExchangeType, TickerWithSignal, WatchlistItemDoc } from '../types/quantiva.ts';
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
  formatVolume,
} from '../components/ui/Primitives.tsx';

interface MarketsViewProps {
  universe: TickerWithSignal[];
  selectedSymbol: string | null;
  onSelectSymbol: (symbol: string | null) => void;
  watchlistItems: WatchlistItemDoc[];
  onToggleWatchlist: (item: {
    symbol: string;
    exchange: ExchangeType;
    companyName: string;
    isSaved: boolean;
  }) => Promise<void>;
  isAuthenticated: boolean;
  allowGlobalMarkets: boolean;
}

export function MarketsView({
  universe,
  selectedSymbol,
  onSelectSymbol,
  watchlistItems,
  onToggleWatchlist,
  isAuthenticated,
  allowGlobalMarkets,
}: MarketsViewProps) {
  const [search, setSearch] = useState('');
  const [exchangeFilter, setExchangeFilter] = useState<'ALL' | 'PSX' | 'GLOBAL'>('ALL');
  const [range, setRange] = useState<'1mo' | '3mo' | '6mo' | '1y' | '2y'>('3mo');
  const [detail, setDetail] = useState<TickerDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [watchlistMsg, setWatchlistMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedSymbol) {
      setDetail(null);
      return;
    }
    let active = true;
    setDetailLoading(true);
    setDetailError(null);
    fetchTickerDetail(selectedSymbol, range)
      .then((data) => {
        if (active) setDetail(data);
      })
      .catch((err: unknown) => {
        if (active) {
          setDetailError(err instanceof Error ? err.message : 'Failed to load ticker details.');
        }
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedSymbol, range]);

  const filteredUniverse = useMemo(() => {
    const q = search.trim().toLowerCase();
    return universe.filter(({ quote }) => {
      if (exchangeFilter !== 'ALL' && quote.exchange !== exchangeFilter) return false;
      if (!q) return true;
      return (
        quote.symbol.toLowerCase().includes(q) ||
        quote.name.toLowerCase().includes(q) ||
        quote.sector.toLowerCase().includes(q)
      );
    });
  }, [universe, search, exchangeFilter]);

  if (selectedSymbol) {
    const isSaved = watchlistItems.some((w) => w.symbol === selectedSymbol);
    const quote = detail?.quote;
    const signal = detail?.signal;
    const candles = detail?.candles || [];
    const sentimentPoints = candles.filter((c) => typeof c.sentimentScore === 'number');

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onSelectSymbol(null)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Market Universe
          </button>

          {quote && (
            <div className="flex items-center gap-3">
              {!isAuthenticated && (
                <span className="text-xs text-slate-500">Sign in to save to watchlist</span>
              )}
              <button
                type="button"
                disabled={!isAuthenticated}
                onClick={async () => {
                  setWatchlistMsg(null);
                  try {
                    await onToggleWatchlist({
                      symbol: quote.symbol,
                      exchange: quote.exchange,
                      companyName: quote.name,
                      isSaved,
                    });
                  } catch (err) {
                    setWatchlistMsg(
                      err instanceof Error ? err.message : 'Could not update watchlist.'
                    );
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                  isSaved
                    ? 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                } disabled:opacity-50`}
              >
                {isSaved ? (
                  <>
                    <BookmarkCheck className="w-3.5 h-3.5" /> Saved in Watchlist
                  </>
                ) : (
                  <>
                    <Bookmark className="w-3.5 h-3.5" /> Add to Watchlist
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {watchlistMsg && <ErrorBanner message={watchlistMsg} />}
        {detailError && <ErrorBanner message={detailError} />}

        {detailLoading && !detail ? (
          <TableSkeleton rows={8} />
        ) : quote && signal ? (
          <>
            {/* Ticker Header Strip */}
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-3">
                    <h2 className="text-xl font-bold font-mono text-slate-900">
                      {quote.symbol}
                    </h2>
                    <SignalTag direction={signal.direction} />
                  </div>
                  <p className="text-sm text-slate-700 mt-1">{quote.name}</p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1.5">
                    <span>{quote.exchange}</span>
                    <span aria-hidden="true">·</span>
                    <span>{quote.sector}</span>
                    {quote.shariahCompliant !== null && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {quote.shariahCompliant ? 'Shariah Compliant (KMI-30)' : 'Conventional'}
                        </span>
                      </>
                    )}
                    {quote.cpecRelated && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>CPEC Infrastructure Linked</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                    {formatPrice(quote.price, quote.currency)}
                  </div>
                  <div
                    className={`text-sm font-mono tabular-nums mt-0.5 ${
                      (quote.changePercent ?? 0) >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {quote.change !== null
                      ? `${quote.change >= 0 ? '+' : ''}${quote.change.toFixed(2)}`
                      : '—'}{' '}
                    ({formatSignedPct(quote.changePercent)})
                  </div>
                  <div className="mt-1.5 flex justify-end">
                    <DataStatusLine
                      status={quote.dataStatus}
                      source={quote.source}
                      asOf={quote.asOf}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Price Chart & AI Signal Panel */}
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              <Panel
                className="xl:col-span-2"
                title="Historical Price, SMA & Volume"
                subtitle={quote.delayNotice}
                action={
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                    {(['1mo', '3mo', '6mo', '1y', '2y'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRange(r)}
                        className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors ${
                          range === r
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {r.toUpperCase()}
                      </button>
                    ))}
                  </div>
                }
              >
                {candles.length === 0 ? (
                  <EmptyState
                    title="Historical Candles Unavailable"
                    description={
                      quote.unavailableReason ||
                      'Upstream Yahoo Finance chart data is unavailable for this ticker.'
                    }
                  />
                ) : (
                  <div className="space-y-4">
                    <div className="h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={candles} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                          <XAxis
                            dataKey="date"
                            tick={{ fontSize: 11, fill: '#64748b' }}
                            minTickGap={28}
                          />
                          <YAxis
                            yAxisId="price"
                            domain={['auto', 'auto']}
                            tick={{ fontSize: 11, fill: '#64748b' }}
                            width={58}
                          />
                          <YAxis yAxisId="vol" orientation="right" hide domain={[0, 'dataMax * 4']} />
                          <Tooltip
                            contentStyle={{
                              fontSize: '12px',
                              borderColor: '#e2e8f0',
                              borderRadius: '6px',
                            }}
                          />
                          <Bar yAxisId="vol" dataKey="volume" fill="#e2e8f0" name="Volume" />
                          <Area
                            yAxisId="price"
                            type="monotone"
                            dataKey="close"
                            stroke="#1d4ed8"
                            fill="#dbeafe"
                            fillOpacity={0.35}
                            strokeWidth={2}
                            name={`Close (${quote.currency})`}
                          />
                          <Line
                            yAxisId="price"
                            type="monotone"
                            dataKey="sma20"
                            stroke="#0f766e"
                            strokeWidth={1.5}
                            dot={false}
                            name="SMA-20"
                          />
                          <Line
                            yAxisId="price"
                            type="monotone"
                            dataKey="sma50"
                            stroke="#b45309"
                            strokeWidth={1.5}
                            dot={false}
                            name="SMA-50"
                          />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-slate-100 text-xs">
                      <div>
                        <span className="text-slate-500">Day Range</span>
                        <div className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                          {formatPrice(quote.dayLow)} – {formatPrice(quote.dayHigh)}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500">Latest Volume</span>
                        <div className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                          {formatVolume(quote.volume)}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500">RSI (14)</span>
                        <div className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                          {quote.rsi14 !== null ? quote.rsi14.toFixed(1) : '—'}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500">20D Volatility (Ann.)</span>
                        <div className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                          {quote.volatility20d !== null ? `${quote.volatility20d.toFixed(1)}%` : '—'}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </Panel>

              <Panel title="Quantiva Signal Inference" subtitle={signal.modelNote}>
                <div className="space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <div>
                      <div className="text-xs text-slate-500">Directional Signal</div>
                      <div className="mt-1">
                        <SignalTag direction={signal.direction} />
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-slate-500">Alpha Score</div>
                      <div className="text-xl font-bold font-mono tabular-nums text-slate-900">
                        {signal.alphaScore >= 0 ? '+' : ''}
                        {signal.alphaScore.toFixed(3)}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-slate-500">Confidence</span>
                      <div className="font-mono font-semibold text-slate-900 mt-0.5">
                        {Math.round(signal.confidence * 100)}%
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">Market Regime</span>
                      <div className="mt-0.5">
                        <RegimeText regime={signal.regime} />
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">News Sentiment</span>
                      <div className="mt-0.5">
                        <SentimentText sentiment={signal.sentiment} score={signal.sentimentScore} />
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">Crisis Guard</span>
                      <div className="font-medium mt-0.5 text-slate-900">
                        {signal.crisisMode ? 'Triggered' : 'Normal'}
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100">
                    <div className="text-xs font-medium text-slate-700 mb-2">
                      Contributing Factors
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-4">
                      {signal.contributingFactors.map((f, idx) => (
                        <li key={idx}>{f}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                    Generated {formatShortDate(signal.generatedAt)} · Engine: {signal.engineSource}
                  </div>
                </div>
              </Panel>
            </div>

            {/* Sentiment Timeline & Related Intelligence */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Panel
                title="Chronological Sentiment Alignment"
                subtitle="Binary-search aligned 7-day rolling news lexicon score (zero look-ahead bias)"
              >
                {sentimentPoints.length === 0 ? (
                  <EmptyState
                    title="No Aligned Sentiment Points"
                    description="No recent RSS headlines matched this ticker or sector within the chart lookback window."
                  />
                ) : (
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={sentimentPoints}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} minTickGap={24} />
                        <YAxis domain={[-1, 1]} tick={{ fontSize: 11, fill: '#64748b' }} width={42} />
                        <Tooltip />
                        <Line
                          type="monotone"
                          dataKey="sentimentScore"
                          stroke="#0f766e"
                          strokeWidth={2}
                          dot={false}
                          name="Aligned Sentiment"
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Panel>

              <Panel
                title="Related Market & Geopolitical Intelligence"
                subtitle={`Relevant headlines for ${quote.symbol} and ${quote.sector}`}
              >
                {detail?.relatedNews.length === 0 ? (
                  <EmptyState
                    title="No Direct News Matches"
                    description="No recent ingested articles directly referenced this symbol or sector."
                  />
                ) : (
                  <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                    {detail?.relatedNews.map((art) => (
                      <a
                        key={art.id}
                        href={art.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block py-2.5 first:pt-0 hover:bg-slate-50 rounded px-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span>
                            {art.source} · {formatShortDate(art.publishedAt)}
                          </span>
                          <SentimentText sentiment={art.sentiment} />
                        </div>
                        <div className="text-xs font-medium text-slate-900 mt-0.5 flex items-start justify-between gap-2">
                          <span>{art.title}</span>
                          <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        </div>
                      </a>
                    ))}
                  </div>
                )}
              </Panel>
            </div>
          </>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Panel
        title="Market Coverage & Instrument Explorer"
        subtitle="PSX primary equities and global macro benchmarks · Select any row to open full chart, signal, and sentiment dossier"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ticker, company, or sector (e.g., OGDC, Banking)..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(['ALL', 'PSX', 'GLOBAL'] as const).map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setExchangeFilter(ex)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  exchangeFilter === ex
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {ex === 'ALL' ? 'All Markets' : ex === 'PSX' ? 'PSX (Pakistan)' : 'Global Benchmarks'}
              </button>
            ))}
          </div>
        </div>

        {exchangeFilter === 'GLOBAL' && !allowGlobalMarkets && (
          <div className="mb-4 px-3 py-2 bg-slate-50 border border-slate-200 rounded text-xs text-slate-600">
            Global market expansion belongs to the Premium ($17/mo) tier in production; macro benchmarks (SPY, QQQ, Brent, USD/PKR) are visible here for macro correlation context.
          </div>
        )}

        {filteredUniverse.length === 0 ? (
          <EmptyState
            title="No Matching Instruments"
            description="No tickers matched your search or exchange filter."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-3 font-medium">Symbol</th>
                  <th className="py-2.5 px-3 font-medium">Exchange / Sector</th>
                  <th className="py-2.5 px-3 font-medium text-right">Last Price</th>
                  <th className="py-2.5 px-3 font-medium text-right">1D Change</th>
                  <th className="py-2.5 px-3 font-medium text-right">Volume</th>
                  <th className="py-2.5 px-3 font-medium">Signal</th>
                  <th className="py-2.5 px-3 font-medium text-right">Alpha</th>
                  <th className="py-2.5 pl-3 font-medium">Data Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUniverse.map(({ quote, signal }) => (
                  <tr
                    key={quote.symbol}
                    onClick={() => onSelectSymbol(quote.symbol)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 pr-3">
                      <div className="font-mono font-semibold text-slate-900">
                        {quote.symbol}
                      </div>
                      <div className="text-slate-500 truncate max-w-[200px]">{quote.name}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {quote.exchange} · {quote.sector}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                      {formatPrice(quote.price, quote.currency)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                        quote.changePercent === null
                          ? 'text-slate-400'
                          : quote.changePercent >= 0
                            ? 'text-emerald-700'
                            : 'text-red-700'
                      }`}
                    >
                      {formatSignedPct(quote.changePercent)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {formatVolume(quote.volume)}
                    </td>
                    <td className="py-2.5 px-3">
                      <SignalTag direction={signal.direction} />
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {signal.alphaScore >= 0 ? '+' : ''}
                      {signal.alphaScore.toFixed(2)}
                    </td>
                    <td className="py-2.5 pl-3 text-slate-500">
                      {quote.dataStatus === 'UNAVAILABLE' ? 'Unavailable' : 'Delayed (~15m)'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
