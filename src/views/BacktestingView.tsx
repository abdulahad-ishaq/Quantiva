import React, { useState } from 'react';
import { Play } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { runBacktestApi } from '../lib/api.ts';
import type {
  BacktestResult,
  BacktestStrategyConfig,
  TickerWithSignal,
  TierEntitlements,
} from '../types/quantiva.ts';
import {
  EmptyState,
  ErrorBanner,
  Panel,
  formatPrice,
  formatSignedPct,
} from '../components/ui/Primitives.tsx';

interface BacktestingViewProps {
  isAuthenticated: boolean;
  onSignIn: () => void;
  getIdToken: () => Promise<string | null>;
  universe: TickerWithSignal[];
  entitlements: TierEntitlements;
}

export function BacktestingView({
  isAuthenticated,
  onSignIn,
  getIdToken,
  universe,
  entitlements,
}: BacktestingViewProps) {
  const defaultEnd = new Date().toISOString().slice(0, 10);
  const defaultStart = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const [symbol, setSymbol] = useState('OGDC.KA');
  const [strategy, setStrategy] =
    useState<BacktestStrategyConfig['strategy']>('SMA_CROSSOVER');
  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(defaultEnd);
  const [initialCapital, setInitialCapital] = useState('1000000');
  const [transactionCostBps, setTransactionCostBps] = useState('15');
  const [positionSizePct, setPositionSizePct] = useState('100');

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BacktestResult | null>(null);

  if (!isAuthenticated) {
    return (
      <Panel title="Chronological Strategy Backtesting">
        <EmptyState
          title="Authentication Required"
          description="Sign in to run server-validated historical backtests with strict t-1 execution and zero look-ahead bias."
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

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setRunning(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired. Please sign in again.');

      const res = await runBacktestApi(token, {
        symbol,
        startDate,
        endDate,
        strategy,
        initialCapital: Number(initialCapital),
        transactionCostBps: Number(transactionCostBps),
        positionSizePct: Number(positionSizePct),
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backtest execution failed.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      {!entitlements.allowAdvancedBacktesting && (
        <div className="px-4 py-2.5 bg-slate-100 border border-slate-200 rounded-md text-xs text-slate-700">
          {entitlements.label} Tier Notice: Quantitative baseline backtesting is active for evaluation. Walk-forward Quantiva neural BiLSTM validation requires Premium ($17/mo) + a connected Quantiva Python model server.
        </div>
      )}

      <Panel
        title="Strategy Configuration & Chronological Backtester"
        subtitle="Signals computed at day t-1 close execute at day t close · Zero look-ahead bias"
      >
        <form onSubmit={handleRun} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block text-slate-600 font-medium mb-1">Ticker</label>
            <select
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white font-mono"
            >
              {universe.map(({ quote }) => (
                <option key={quote.symbol} value={quote.symbol}>
                  {quote.symbol} — {quote.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-600 font-medium mb-1">Strategy</label>
            <select
              value={strategy}
              onChange={(e) =>
                setStrategy(e.target.value as BacktestStrategyConfig['strategy'])
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white"
            >
              <option value="SMA_CROSSOVER">SMA-20 / SMA-50 Trend Crossover</option>
              <option value="RSI_MEAN_REVERSION">RSI-14 Mean Reversion (&lt;35 / &gt;65)</option>
              <option value="VOLATILITY_REGIME">Volatility Regime Filter (&lt;35% Vol)</option>
              <option value="QUANTIVA_BILSTM">Quantiva Neural BiLSTM (Requires Model Server)</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-600 font-medium mb-1">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white font-mono"
            />
          </div>

          <div>
            <label className="block text-slate-600 font-medium mb-1">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white font-mono"
            />
          </div>

          <div>
            <label className="block text-slate-600 font-medium mb-1">Initial Capital</label>
            <input
              type="number"
              min="1000"
              step="1000"
              value={initialCapital}
              onChange={(e) => setInitialCapital(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white font-mono"
            />
          </div>

          <div>
            <label className="block text-slate-600 font-medium mb-1">Transaction Cost (bps)</label>
            <input
              type="number"
              min="0"
              max="500"
              value={transactionCostBps}
              onChange={(e) => setTransactionCostBps(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white font-mono"
            />
          </div>

          <div>
            <label className="block text-slate-600 font-medium mb-1">Position Sizing (%)</label>
            <input
              type="number"
              min="5"
              max="100"
              value={positionSizePct}
              onChange={(e) => setPositionSizePct(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white font-mono"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={running}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {running ? 'Running Validation...' : 'Run Backtest'}
            </button>
          </div>
        </form>
      </Panel>

      {error && <ErrorBanner message={error} />}

      {result && !result.available && (
        <Panel title="Backtest Engine Status">
          <EmptyState
            title="Strategy Engine Not Available"
            description={
              result.unavailableReason ||
              'The selected backtesting engine is not yet connected.'
            }
          />
        </Panel>
      )}

      {result && result.available && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Strategy Return</div>
              <div
                className={`text-lg font-bold font-mono tabular-nums mt-1 ${
                  result.metrics.totalReturnPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {formatSignedPct(result.metrics.totalReturnPct)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Buy &amp; Hold Benchmark</div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatSignedPct(result.metrics.benchmarkReturnPct)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Sharpe Ratio</div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
                {result.metrics.sharpeRatio.toFixed(2)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Max Drawdown</div>
              <div className="text-lg font-bold font-mono tabular-nums text-red-700 mt-1">
                {result.metrics.maxDrawdownPct.toFixed(2)}%
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Win Rate (Active Days)</div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
                {result.metrics.winRatePct.toFixed(1)}%
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Trades / Days</div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
                {result.metrics.tradeCount} / {result.tradingDays}
              </div>
            </div>
          </div>

          <Panel
            title={`Equity Curve: ${result.symbol} (${result.periodStart} to ${result.periodEnd})`}
            subtitle={result.validationNote}
          >
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={result.equityCurve} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} minTickGap={30} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    width={72}
                    tickFormatter={(v) => formatPrice(Number(v))}
                  />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line
                    type="monotone"
                    dataKey="strategyEquity"
                    stroke="#1d4ed8"
                    strokeWidth={2}
                    dot={false}
                    name={`Strategy (${result.currency})`}
                  />
                  <Line
                    type="monotone"
                    dataKey="benchmarkEquity"
                    stroke="#64748b"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    dot={false}
                    name={`Buy & Hold (${result.currency})`}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
