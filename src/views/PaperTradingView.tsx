import React, { useMemo, useState } from 'react';
import { Briefcase, Plus } from 'lucide-react';
import { validatePaperOrderApi } from '../lib/api.ts';
import type {
  PaperPortfolioDoc,
  PaperPositionDoc,
  PaperTransactionDoc,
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

interface PaperTradingViewProps {
  isAuthenticated: boolean;
  onSignIn: () => void;
  getIdToken: () => Promise<string | null>;
  entitlements: TierEntitlements;
  universe: TickerWithSignal[];
  portfolios: PaperPortfolioDoc[];
  activePortfolioId: string | null;
  setActivePortfolioId: (id: string | null) => void;
  positions: PaperPositionDoc[];
  transactions: PaperTransactionDoc[];
  onCreatePortfolio: (input: {
    name: string;
    currency: 'PKR' | 'USD';
    initialCapital: number;
  }) => Promise<string>;
  onExecuteValidatedTrade: (params: {
    portfolio: PaperPortfolioDoc;
    execution: {
      symbol: string;
      exchange: 'PSX' | 'GLOBAL';
      side: 'BUY' | 'SELL';
      quantity: number;
      unitPrice: number;
      fee: number;
      totalAmount: number;
      currency: 'PKR' | 'USD';
    };
    existingPosition?: PaperPositionDoc;
  }) => Promise<void>;
}

export function PaperTradingView({
  isAuthenticated,
  onSignIn,
  getIdToken,
  entitlements,
  universe,
  portfolios,
  activePortfolioId,
  setActivePortfolioId,
  positions,
  transactions,
  onCreatePortfolio,
  onExecuteValidatedTrade,
}: PaperTradingViewProps) {
  const [newName, setNewName] = useState('PSX Alpha Paper Desk');
  const [newCurrency, setNewCurrency] = useState<'PKR' | 'USD'>('PKR');
  const [newCapital, setNewCapital] = useState('1000000');

  const [orderSymbol, setOrderSymbol] = useState('OGDC.KA');
  const [orderSide, setOrderSide] = useState<'BUY' | 'SELL'>('BUY');
  const [orderQty, setOrderQty] = useState('100');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const activePortfolio = useMemo(
    () => portfolios.find((p) => p.id === activePortfolioId) || null,
    [portfolios, activePortfolioId]
  );

  const currencyTickers = useMemo(() => {
    if (!activePortfolio) return universe;
    return universe.filter((u) => u.quote.currency === activePortfolio.currency);
  }, [universe, activePortfolio]);

  const valuation = useMemo(() => {
    if (!activePortfolio) return { holdingsValue: 0, totalEquity: 0, totalReturnPct: 0 };
    let holdingsValue = 0;
    for (const pos of positions) {
      const live = universe.find((u) => u.quote.symbol === pos.symbol);
      const mark = live?.quote.price ?? pos.avgCost;
      holdingsValue += pos.quantity * mark;
    }
    const totalEquity = activePortfolio.cashBalance + holdingsValue;
    const totalReturnPct =
      activePortfolio.initialCapital > 0
        ? ((totalEquity - activePortfolio.initialCapital) / activePortfolio.initialCapital) * 100
        : 0;
    return { holdingsValue, totalEquity, totalReturnPct };
  }, [activePortfolio, positions, universe]);

  if (!isAuthenticated) {
    return (
      <Panel title="Virtual Paper Trading">
        <EmptyState
          title="Sign In Required"
          description="Virtual paper trading portfolios and execution ledgers are stored privately under your authenticated account and validated server-side."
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

  const handleCreatePortfolio = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    const cap = Number(newCapital);
    if (!Number.isFinite(cap) || cap <= 0) {
      setError('Initial virtual capital must be positive.');
      return;
    }
    setBusy(true);
    try {
      await onCreatePortfolio({
        name: newName,
        currency: newCurrency,
        initialCapital: cap,
      });
      setSuccess('Paper portfolio created.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create paper portfolio.');
    } finally {
      setBusy(false);
    }
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePortfolio) return;
    setError(null);
    setSuccess(null);
    const qty = Number(orderQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError('Quantity must be greater than zero.');
      return;
    }

    setBusy(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired. Please sign in again.');

      const existingPos = positions.find((p) => p.symbol === orderSymbol);
      const validation = await validatePaperOrderApi(token, {
        portfolioId: activePortfolio.id,
        symbol: orderSymbol,
        side: orderSide,
        quantity: qty,
        portfolioCurrency: activePortfolio.currency,
        currentCashBalance: activePortfolio.cashBalance,
        currentPositionQty: existingPos?.quantity ?? 0,
      });

      await onExecuteValidatedTrade({
        portfolio: activePortfolio,
        execution: validation.execution,
        existingPosition: existingPos,
      });

      setSuccess(
        `Executed virtual ${validation.execution.side} ${validation.execution.quantity} ${
          validation.execution.symbol
        } @ ${formatPrice(validation.execution.unitPrice, validation.execution.currency)} (Fee: ${formatPrice(
          validation.execution.fee,
          validation.execution.currency
        )})`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order execution failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {!entitlements.allowPaperTrading && (
        <div className="px-4 py-2.5 bg-slate-100 border border-slate-200 rounded-md text-xs text-slate-700">
          {entitlements.label} Tier Notice: Paper Trading belongs to Plus ($5/mo) in production. Sandbox evaluation is active below; all orders are virtual and validated server-side against Yahoo Finance pricing (no real brokerage execution).
        </div>
      )}

      {error && <ErrorBanner message={error} />}
      {success && (
        <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800">
          {success}
        </div>
      )}

      <Panel
        title="Virtual Portfolios"
        subtitle="Create and switch between PKR (PSX) and USD (Global) simulated accounts"
        action={
          portfolios.length > 0 ? (
            <select
              value={activePortfolioId || ''}
              onChange={(e) => setActivePortfolioId(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-md bg-white font-medium"
            >
              {portfolios.map((pf) => (
                <option key={pf.id} value={pf.id}>
                  {pf.name} ({pf.currency})
                </option>
              ))}
            </select>
          ) : null
        }
      >
        <form onSubmit={handleCreatePortfolio} className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Portfolio Name"
            maxLength={60}
            className="px-3 py-2 border border-slate-200 rounded-md bg-white"
          />
          <select
            value={newCurrency}
            onChange={(e) => setNewCurrency(e.target.value as 'PKR' | 'USD')}
            className="px-3 py-2 border border-slate-200 rounded-md bg-white font-mono"
          >
            <option value="PKR">PKR (PSX Equities)</option>
            <option value="USD">USD (Global Benchmarks)</option>
          </select>
          <input
            type="number"
            min="100"
            step="100"
            value={newCapital}
            onChange={(e) => setNewCapital(e.target.value)}
            placeholder="Initial Virtual Capital"
            className="px-3 py-2 border border-slate-200 rounded-md bg-white font-mono"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" /> Create Paper Portfolio
          </button>
        </form>
      </Panel>

      {!activePortfolio ? (
        <Panel>
          <EmptyState
            title="No Paper Portfolio Selected"
            description="Create a virtual PKR or USD portfolio above to start simulating trades."
          />
        </Panel>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Total Equity ({activePortfolio.currency})</div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatPrice(valuation.totalEquity, activePortfolio.currency)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Available Virtual Cash</div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatPrice(activePortfolio.cashBalance, activePortfolio.currency)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Holdings Market Value</div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatPrice(valuation.holdingsValue, activePortfolio.currency)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Cumulative P&amp;L</div>
              <div
                className={`text-lg font-bold font-mono tabular-nums mt-1 ${
                  valuation.totalReturnPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {formatSignedPct(valuation.totalReturnPct)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Panel
              title="Order Execution Ticket"
              subtitle="Server-validated fill at latest Yahoo Finance quote + 15 bps simulated fee"
            >
              <form onSubmit={handlePlaceOrder} className="space-y-4 text-xs">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">
                    Instrument ({activePortfolio.currency})
                  </label>
                  <select
                    value={orderSymbol}
                    onChange={(e) => setOrderSymbol(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white font-mono"
                  >
                    {currencyTickers.map(({ quote }) => (
                      <option key={quote.symbol} value={quote.symbol}>
                        {quote.symbol} — {formatPrice(quote.price, quote.currency)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setOrderSide('BUY')}
                    className={`py-2 font-medium rounded-md border ${
                      orderSide === 'BUY'
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    BUY
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderSide('SELL')}
                    className={`py-2 font-medium rounded-md border ${
                      orderSide === 'SELL'
                        ? 'bg-red-700 text-white border-red-700'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    SELL
                  </button>
                </div>

                <div>
                  <label className="block text-slate-600 font-medium mb-1">Quantity (Shares)</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={orderQty}
                    onChange={(e) => setOrderQty(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white font-mono"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
                >
                  <Briefcase className="w-3.5 h-3.5" />
                  {busy ? 'Validating Order...' : `Submit Virtual ${orderSide} Order`}
                </button>
              </form>
            </Panel>

            <Panel
              className="lg:col-span-2"
              title="Open Positions"
              subtitle="Marked to latest available quote"
            >
              {positions.length === 0 ? (
                <EmptyState
                  title="No Open Positions"
                  description="Submit a virtual BUY order to open an equity position in this paper portfolio."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-3 font-medium">Symbol</th>
                        <th className="py-2 px-3 font-medium text-right">Shares</th>
                        <th className="py-2 px-3 font-medium text-right">Avg Cost</th>
                        <th className="py-2 px-3 font-medium text-right">Mark Price</th>
                        <th className="py-2 pl-3 font-medium text-right">Unrealized P&amp;L</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {positions.map((pos) => {
                        const live = universe.find((u) => u.quote.symbol === pos.symbol);
                        const mark = live?.quote.price ?? pos.avgCost;
                        const pnl = (mark - pos.avgCost) * pos.quantity;
                        const pnlPct =
                          pos.avgCost > 0 ? ((mark - pos.avgCost) / pos.avgCost) * 100 : 0;
                        return (
                          <tr key={pos.symbol}>
                            <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900">
                              {pos.symbol}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                              {pos.quantity.toLocaleString()}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                              {formatPrice(pos.avgCost, activePortfolio.currency)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                              {formatPrice(mark, activePortfolio.currency)}
                            </td>
                            <td
                              className={`py-2.5 pl-3 text-right font-mono tabular-nums ${
                                pnl >= 0 ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {pnl >= 0 ? '+' : ''}
                              {formatPrice(pnl, activePortfolio.currency)} ({formatSignedPct(pnlPct)})
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>

          <Panel title="Immutable Transaction Ledger" subtitle="Append-only paper trade execution history">
            {transactions.length === 0 ? (
              <EmptyState
                title="No Executed Paper Trades"
                description="Your virtual trade executions will be logged here."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3 font-medium">Side</th>
                      <th className="py-2 px-3 font-medium">Symbol</th>
                      <th className="py-2 px-3 font-medium text-right">Qty</th>
                      <th className="py-2 px-3 font-medium text-right">Fill Price</th>
                      <th className="py-2 px-3 font-medium text-right">Fee</th>
                      <th className="py-2 pl-3 font-medium text-right">Net Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td
                          className={`py-2 pr-3 font-mono font-semibold ${
                            tx.side === 'BUY' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {tx.side}
                        </td>
                        <td className="py-2 px-3 font-mono font-medium text-slate-900">
                          {tx.symbol}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {tx.quantity.toLocaleString()}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {formatPrice(tx.price, tx.currency)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500">
                          {formatPrice(tx.fee, tx.currency)}
                        </td>
                        <td className="py-2 pl-3 text-right font-mono tabular-nums font-medium">
                          {formatPrice(tx.totalAmount, tx.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
