import React, { useMemo, useState } from 'react';
import { ArrowUpDown, RotateCcw } from 'lucide-react';
import type { MarketRegime, SentimentLabel, TickerWithSignal } from '../types/quantiva.ts';
import {
  EmptyState,
  Panel,
  RegimeText,
  SentimentText,
  SignalTag,
  formatPrice,
  formatSignedPct,
  formatVolume,
} from '../components/ui/Primitives.tsx';

type SortField = 'symbol' | 'price' | 'changePercent' | 'alphaScore' | 'rsi14' | 'volume';

export function ScreenerView({
  universe,
  onSelectTicker,
}: {
  universe: TickerWithSignal[];
  onSelectTicker: (symbol: string) => void;
}) {
  const psxOnly = useMemo(
    () => universe.filter((u) => u.quote.exchange === 'PSX' && !u.quote.isIndex),
    [universe]
  );

  const sectors = useMemo(
    () => ['All', ...Array.from(new Set(psxOnly.map((u) => u.quote.sector)))],
    [psxOnly]
  );

  const [minAlpha, setMinAlpha] = useState<string>('-1');
  const [regime, setRegime] = useState<'All' | MarketRegime>('All');
  const [rsiFilter, setRsiFilter] = useState<'All' | 'OVERSOLD' | 'NEUTRAL' | 'OVERBOUGHT'>('All');
  const [minVolume, setMinVolume] = useState<string>('0');
  const [sentiment, setSentiment] = useState<'All' | SentimentLabel>('All');
  const [sector, setSector] = useState<string>('All');
  const [shariahOnly, setShariahOnly] = useState(false);
  const [cpecOnly, setCpecOnly] = useState(false);

  const [sortField, setSortField] = useState<SortField>('alphaScore');
  const [sortDesc, setSortDesc] = useState(true);

  const resetFilters = () => {
    setMinAlpha('-1');
    setRegime('All');
    setRsiFilter('All');
    setMinVolume('0');
    setSentiment('All');
    setSector('All');
    setShariahOnly(false);
    setCpecOnly(false);
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDesc((d) => !d);
    } else {
      setSortField(field);
      setSortDesc(true);
    }
  };

  const filtered = useMemo(() => {
    const alphaMin = Number(minAlpha);
    const volMin = Number(minVolume);

    const rows = psxOnly.filter(({ quote, signal }) => {
      if (Number.isFinite(alphaMin) && signal.alphaScore < alphaMin) return false;
      if (regime !== 'All' && signal.regime !== regime) return false;
      if (sentiment !== 'All' && signal.sentiment !== sentiment) return false;
      if (sector !== 'All' && quote.sector !== sector) return false;
      if (shariahOnly && quote.shariahCompliant !== true) return false;
      if (cpecOnly && !quote.cpecRelated) return false;

      if (Number.isFinite(volMin) && volMin > 0) {
        if (quote.volume === null || quote.volume < volMin) return false;
      }

      if (rsiFilter !== 'All') {
        if (quote.rsi14 === null) return false;
        if (rsiFilter === 'OVERSOLD' && quote.rsi14 >= 35) return false;
        if (rsiFilter === 'NEUTRAL' && (quote.rsi14 < 35 || quote.rsi14 > 70)) return false;
        if (rsiFilter === 'OVERBOUGHT' && quote.rsi14 <= 70) return false;
      }

      return true;
    });

    rows.sort((a, b) => {
      let va: number | string = 0;
      let vb: number | string = 0;
      if (sortField === 'symbol') {
        va = a.quote.symbol;
        vb = b.quote.symbol;
      } else if (sortField === 'price') {
        va = a.quote.price ?? -Infinity;
        vb = b.quote.price ?? -Infinity;
      } else if (sortField === 'changePercent') {
        va = a.quote.changePercent ?? -Infinity;
        vb = b.quote.changePercent ?? -Infinity;
      } else if (sortField === 'alphaScore') {
        va = a.signal.alphaScore;
        vb = b.signal.alphaScore;
      } else if (sortField === 'rsi14') {
        va = a.quote.rsi14 ?? -Infinity;
        vb = b.quote.rsi14 ?? -Infinity;
      } else if (sortField === 'volume') {
        va = a.quote.volume ?? -Infinity;
        vb = b.quote.volume ?? -Infinity;
      }

      if (typeof va === 'string' && typeof vb === 'string') {
        return sortDesc ? vb.localeCompare(va) : va.localeCompare(vb);
      }
      return sortDesc ? Number(vb) - Number(va) : Number(va) - Number(vb);
    });

    return rows;
  }, [
    psxOnly,
    minAlpha,
    regime,
    rsiFilter,
    minVolume,
    sentiment,
    sector,
    shariahOnly,
    cpecOnly,
    sortField,
    sortDesc,
  ]);

  const unavailableCount = psxOnly.filter((x) => x.quote.dataStatus === 'UNAVAILABLE').length;

  return (
    <div className="space-y-6">
      <Panel
        title="PSX Multi-Factor Equity Screener"
        subtitle="Combine quantitative alpha, technical regime, Shariah KMI-30, and CPEC infrastructure filters"
        action={
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Filters
          </button>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-5 pb-5 border-b border-slate-100 text-xs">
          <div>
            <label className="block text-slate-600 font-medium mb-1">Min Alpha Score</label>
            <select
              value={minAlpha}
              onChange={(e) => setMinAlpha(e.target.value)}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-md bg-white font-mono"
            >
              <option value="-1">Any (-1.00 to +1.00)</option>
              <option value="0">&ge; 0.00 (Neutral/Long)</option>
              <option value="0.15">&ge; +0.15 (LONG Signal)</option>
              <option value="0.35">&ge; +0.35 (High Conviction)</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-600 font-medium mb-1">Market Regime</label>
            <select
              value={regime}
              onChange={(e) => setRegime(e.target.value as 'All' | MarketRegime)}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-md bg-white"
            >
              <option value="All">All Regimes</option>
              <option value="Bull">Bull Regime</option>
              <option value="Neutral">Neutral Regime</option>
              <option value="Bear">Bear Regime</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-600 font-medium mb-1">RSI (14) Band</label>
            <select
              value={rsiFilter}
              onChange={(e) =>
                setRsiFilter(e.target.value as 'All' | 'OVERSOLD' | 'NEUTRAL' | 'OVERBOUGHT')
              }
              className="w-full px-2.5 py-2 border border-slate-200 rounded-md bg-white"
            >
              <option value="All">All RSI Levels</option>
              <option value="OVERSOLD">Oversold (&lt; 35)</option>
              <option value="NEUTRAL">Neutral (35 – 70)</option>
              <option value="OVERBOUGHT">Overbought (&gt; 70)</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-600 font-medium mb-1">Min Daily Volume</label>
            <select
              value={minVolume}
              onChange={(e) => setMinVolume(e.target.value)}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-md bg-white font-mono"
            >
              <option value="0">Any Volume</option>
              <option value="100000">&ge; 100K Shares</option>
              <option value="500000">&ge; 500K Shares</option>
              <option value="1000000">&ge; 1.0M Shares</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-600 font-medium mb-1">News Sentiment</label>
            <select
              value={sentiment}
              onChange={(e) => setSentiment(e.target.value as 'All' | SentimentLabel)}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-md bg-white"
            >
              <option value="All">All Sentiments</option>
              <option value="Positive">Positive</option>
              <option value="Neutral">Neutral</option>
              <option value="Negative">Negative</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-600 font-medium mb-1">PSX Sector</label>
            <select
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-md bg-white"
            >
              {sectors.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end pb-1">
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
              <input
                type="checkbox"
                checked={shariahOnly}
                onChange={(e) => setShariahOnly(e.target.checked)}
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              Shariah Compliant (KMI-30)
            </label>
          </div>

          <div className="flex items-end pb-1">
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
              <input
                type="checkbox"
                checked={cpecOnly}
                onChange={(e) => setCpecOnly(e.target.checked)}
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              CPEC Infrastructure Linked
            </label>
          </div>
        </div>

        {unavailableCount > 0 && (
          <div className="mb-4 px-3 py-2 bg-amber-50 border border-amber-200 rounded text-xs text-amber-800">
            Note: {unavailableCount} PSX ticker(s) currently have unavailable quote/RSI/volume data from Yahoo Finance and are excluded from numerical filters requiring those metrics.
          </div>
        )}

        <div className="text-xs text-slate-500 mb-3">
          Showing {filtered.length} of {psxOnly.length} PSX constituents
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title="No Matching PSX Equities"
            description="No equities satisfied all combined filter criteria. Relax one or more filters to view candidates."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-3 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort('symbol')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      Ticker <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 font-medium">Sector & Flags</th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('price')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      Price <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('changePercent')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      1D % <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('rsi14')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      RSI-14 <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('volume')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      Volume <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 font-medium">Signal</th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('alphaScore')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      Alpha <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 pl-3 font-medium">Regime & Sentiment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(({ quote, signal }) => (
                  <tr
                    key={quote.symbol}
                    onClick={() => onSelectTicker(quote.symbol)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="py-2.5 pr-3">
                      <div className="font-mono font-semibold text-slate-900">{quote.symbol}</div>
                      <div className="text-slate-500 truncate max-w-[160px]">{quote.name}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      <div>{quote.sector}</div>
                      <div className="text-[11px] text-slate-400">
                        {[
                          quote.shariahCompliant ? 'Shariah' : null,
                          quote.cpecRelated ? 'CPEC' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Conventional'}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {formatPrice(quote.price, quote.currency)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                        (quote.changePercent ?? 0) >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatSignedPct(quote.changePercent)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {quote.rsi14 !== null ? quote.rsi14.toFixed(1) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {formatVolume(quote.volume)}
                    </td>
                    <td className="py-2.5 px-3">
                      <SignalTag direction={signal.direction} />
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                      {signal.alphaScore >= 0 ? '+' : ''}
                      {signal.alphaScore.toFixed(2)}
                    </td>
                    <td className="py-2.5 pl-3">
                      <div className="flex flex-col gap-0.5">
                        <RegimeText regime={signal.regime} />
                        <SentimentText sentiment={signal.sentiment} />
                      </div>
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
