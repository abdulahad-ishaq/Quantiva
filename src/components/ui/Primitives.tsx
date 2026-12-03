import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import type {
  MarketDataStatus,
  MarketRegime,
  SentimentLabel,
  SignalDirection,
} from '../../types/quantiva.ts';

export function formatPrice(value: number | null | undefined, currency?: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  const formatted = value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return currency ? `${currency} ${formatted}` : formatted;
}

export function formatSignedPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
}

export function formatVolume(vol: number | null | undefined): string {
  if (vol === null || vol === undefined || !Number.isFinite(vol) || vol === 0) {
    return '—';
  }
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(1)}K`;
  return vol.toLocaleString('en-US');
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SignalTag({ direction }: { direction: SignalDirection }) {
  const styles: Record<SignalDirection, string> = {
    LONG: 'text-emerald-800 bg-emerald-50 border-emerald-200',
    SHORT: 'text-red-800 bg-red-50 border-red-200',
    FLAT: 'text-slate-700 bg-slate-100 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-mono font-medium rounded border whitespace-nowrap shrink-0 ${styles[direction]}`}
    >
      {direction}
    </span>
  );
}

export function SentimentText({
  sentiment,
  score,
}: {
  sentiment: SentimentLabel;
  score?: number;
}) {
  const color =
    sentiment === 'Positive'
      ? 'text-emerald-700'
      : sentiment === 'Negative'
        ? 'text-red-700'
        : 'text-slate-600';
  return (
    <span className={`font-medium tabular-nums whitespace-nowrap ${color}`}>
      {sentiment}
      {typeof score === 'number' ? ` (${score >= 0 ? '+' : ''}${score.toFixed(2)})` : ''}
    </span>
  );
}

export function RegimeText({ regime }: { regime: MarketRegime }) {
  const color =
    regime === 'Bull'
      ? 'text-emerald-700'
      : regime === 'Bear'
        ? 'text-red-700'
        : 'text-slate-700';
  return <span className={`font-medium whitespace-nowrap ${color}`}>{regime} Regime</span>;
}

export function DataStatusLine({
  status,
  source,
  asOf,
}: {
  status: MarketDataStatus;
  source: string;
  asOf: string | null;
}) {
  const label =
    status === 'LIVE'
      ? 'Live Feed'
      : status === 'DELAYED'
        ? 'Delayed (~15m)'
        : 'Data Unavailable';
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
      <span className={status === 'UNAVAILABLE' ? 'text-amber-700 font-medium' : ''}>
        {label}
      </span>
      <span aria-hidden="true">·</span>
      <span>{source}</span>
      {asOf && (
        <>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{formatShortDate(asOf)}</span>
        </>
      )}
    </div>
  );
}

export function Panel({
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`bg-white border border-slate-200 rounded-lg ${className}`}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-100">
          <div className="min-w-0">
            {title && (
              <h2 className="text-sm font-semibold text-slate-900 tracking-tight">
                {title}
              </h2>
            )}
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-md bg-slate-50/50">
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <p className="text-xs text-slate-600 max-w-md mx-auto mt-1.5 leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800"
    >
      <div className="flex items-center gap-2 min-w-0">
        <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-red-800 bg-white border border-red-200 rounded hover:bg-red-100 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-2.5 animate-pulse">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-9 bg-slate-100 rounded border border-slate-100"
        />
      ))}
    </div>
  );
}
