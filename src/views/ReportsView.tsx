import React, { useState } from 'react';
import { Download, FileText, Printer, Trash2 } from 'lucide-react';
import type {
  GeneratedReportDoc,
  MarketOverviewPayload,
  NewsArticle,
  TierEntitlements,
} from '../types/quantiva.ts';
import {
  EmptyState,
  ErrorBanner,
  Panel,
  formatPrice,
  formatSignedPct,
} from '../components/ui/Primitives.tsx';

interface ReportsViewProps {
  isAuthenticated: boolean;
  onSignIn: () => void;
  entitlements: TierEntitlements;
  overview: MarketOverviewPayload | null;
  articles: NewsArticle[];
  reports: GeneratedReportDoc[];
  onSaveReport: (input: {
    title: string;
    reportType: GeneratedReportDoc['reportType'];
    symbol: string;
    summary: string;
    format: GeneratedReportDoc['format'];
  }) => Promise<void>;
  onDeleteReport: (id: string) => Promise<void>;
}

export function ReportsView({
  isAuthenticated,
  onSignIn,
  entitlements,
  overview,
  articles,
  reports,
  onSaveReport,
  onDeleteReport,
}: ReportsViewProps) {
  const [reportType, setReportType] =
    useState<GeneratedReportDoc['reportType']>('MARKET_BRIEF');
  const [symbol, setSymbol] = useState('OGDC.KA');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const exportCsvUniverse = () => {
    if (!overview) return;
    const headers = [
      'Symbol',
      'Name',
      'Exchange',
      'Sector',
      'Currency',
      'Price',
      'ChangePct',
      'Volume',
      'Signal',
      'AlphaScore',
      'Confidence',
      'Regime',
      'Sentiment',
      'DataStatus',
      'AsOf',
    ];
    const rows = overview.universe.map(({ quote, signal }) => [
      quote.symbol,
      `"${quote.name.replace(/"/g, '""')}"`,
      quote.exchange,
      `"${quote.sector}"`,
      quote.currency,
      quote.price ?? '',
      quote.changePercent ?? '',
      quote.volume ?? '',
      signal.direction,
      signal.alphaScore,
      signal.confidence,
      signal.regime,
      signal.sentiment,
      quote.dataStatus,
      quote.asOf ?? '',
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `quantiva_psx_signals_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleGenerateBrief = async () => {
    if (!overview) return;
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const target = overview.universe.find((u) => u.quote.symbol === symbol);
      const title =
        reportType === 'MARKET_BRIEF'
          ? `PSX Daily Intelligence Brief (${new Date().toISOString().slice(0, 10)})`
          : reportType === 'TICKER_DOSSIER'
            ? `Equity Dossier: ${symbol}`
            : `Market & Regime Audit (${new Date().toISOString().slice(0, 10)})`;

      const lines: string[] = [];
      if (reportType === 'TICKER_DOSSIER' && target) {
        lines.push(
          `${target.quote.symbol} (${target.quote.name}) — ${target.quote.sector}`,
          `Price: ${formatPrice(target.quote.price, target.quote.currency)} (${formatSignedPct(
            target.quote.changePercent
          )}) | Status: ${target.quote.dataStatus}`,
          `Quantiva Signal: ${target.signal.direction} | Alpha: ${target.signal.alphaScore.toFixed(
            3
          )} | Regime: ${target.signal.regime} | Sentiment: ${target.signal.sentiment}`,
          `Drivers: ${target.signal.contributingFactors.join('; ')}`
        );
      } else {
        lines.push(
          `KSE-100: ${overview.kse100?.price ?? 'Unavailable'} (${formatSignedPct(
            overview.kse100?.changePercent
          )}) | Breadth: ${overview.breadth.advancers} Adv / ${overview.breadth.decliners} Dec`,
          `Dominant Regime: ${overview.dominantRegime} | News Sentiment: ${overview.marketSentiment.label} (${overview.marketSentiment.score}) | Crisis Guard: ${
            overview.marketSentiment.crisisMode ? 'ACTIVE' : 'Normal'
          }`,
          `Top Headlines: ${articles
            .slice(0, 3)
            .map((a) => `${a.source}: ${a.title}`)
            .join(' | ')}`
        );
      }

      await onSaveReport({
        title,
        reportType,
        symbol: reportType === 'TICKER_DOSSIER' ? symbol : '^KSE',
        summary: lines.join('\n'),
        format: 'MARKDOWN',
      });
      setSuccess('Intelligence report generated and saved to your archive.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate report.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {!entitlements.allowCsvExport && (
        <div className="px-4 py-2.5 bg-slate-100 border border-slate-200 rounded-md text-xs text-slate-700">
          {entitlements.label} Tier Notice: CSV exports and PDF reports belong to Plus ($5/mo) and Advanced Intelligence Reports belong to Premium ($17/mo) in production. Evaluation export controls are enabled below.
        </div>
      )}

      {error && <ErrorBanner message={error} />}
      {success && (
        <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800">
          {success}
        </div>
      )}

      <Panel
        title="Intelligence Reports & Data Exports"
        subtitle="Generate structured market briefs from verified quotes and RSS intelligence, or export datasets"
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exportCsvUniverse}
              disabled={!overview}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" /> Export Signals CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              <Printer className="w-3.5 h-3.5" /> Print / PDF
            </button>
          </div>
        }
      >
        {!isAuthenticated ? (
          <EmptyState
            title="Sign In to Save Reports"
            description="CSV exports work immediately above. Sign in to generate and archive personalized intelligence reports in your account."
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
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pb-5 border-b border-slate-100 text-xs">
              <select
                value={reportType}
                onChange={(e) =>
                  setReportType(e.target.value as GeneratedReportDoc['reportType'])
                }
                className="px-3 py-2 border border-slate-200 rounded-md bg-white"
              >
                <option value="MARKET_BRIEF">PSX Market &amp; Macro Brief</option>
                <option value="TICKER_DOSSIER">Single-Ticker Alpha Dossier</option>
                <option value="PORTFOLIO_AUDIT">Regime &amp; Risk Audit</option>
              </select>

              <select
                value={symbol}
                disabled={reportType !== 'TICKER_DOSSIER'}
                onChange={(e) => setSymbol(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-md bg-white font-mono disabled:opacity-50"
              >
                {overview?.universe.map(({ quote }) => (
                  <option key={quote.symbol} value={quote.symbol}>
                    {quote.symbol} — {quote.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={busy || !overview}
                onClick={handleGenerateBrief}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
              >
                <FileText className="w-3.5 h-3.5" />
                {busy ? 'Archiving...' : 'Generate & Archive Report'}
              </button>
            </div>

            {reports.length === 0 ? (
              <EmptyState
                title="No Saved Reports"
                description="Generate a market brief or ticker dossier above to archive snapshots for audit and comparison."
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {reports.map((rep) => (
                  <div key={rep.id} className="py-3.5 first:pt-0">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">{rep.title}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {rep.reportType} · {rep.symbol} · {rep.format}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteReport(rep.id)}
                        aria-label="Delete report"
                        className="p-1.5 text-slate-400 hover:text-red-700 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <pre className="mt-2 text-xs text-slate-700 whitespace-pre-wrap font-sans leading-relaxed bg-slate-50 p-3 rounded border border-slate-100">
                      {rep.summary}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Panel>
    </div>
  );
}
