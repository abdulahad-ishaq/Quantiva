import { serverConfig } from '../config/env.ts';
import { LRUCache } from './cache.ts';
import { fetchTickerQuote } from './marketDataService.ts';

export interface MacroSummary {
  configured: boolean;
  source: string;
  note: string;
  items: {
    id: string;
    label: string;
    value: string;
    change?: string | null;
    asOf: string | null;
  }[];
}

const macroCache = new LRUCache<string, MacroSummary>(5, 300_000);

async function fetchFredSeries(seriesId: string): Promise<{ value: string; date: string } | null> {
  if (!serverConfig.fredApiKey) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const url = `https://api.stlouisfed.org/fred/series/observations?series_id=${encodeURIComponent(
      seriesId
    )}&api_key=${encodeURIComponent(serverConfig.fredApiKey)}&file_type=json&sort_order=desc&limit=1`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      observations?: Array<{ value?: string; date?: string }>;
    };
    const obs = json.observations?.[0];
    if (!obs?.value || obs.value === '.') return null;
    return { value: obs.value, date: obs.date || '' };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchMacroIndicators(): Promise<MacroSummary> {
  const cached = macroCache.get('macro_summary');
  if (cached) return cached;

  const [usdpkr, brent] = await Promise.all([
    fetchTickerQuote('PKR=X'),
    fetchTickerQuote('BZ=F'),
  ]);

  const items: MacroSummary['items'] = [];

  if (usdpkr.price !== null) {
    items.push({
      id: 'PKR=X',
      label: 'USD / PKR FX Rate',
      value: `${usdpkr.price.toFixed(2)} PKR`,
      change:
        usdpkr.changePercent !== null
          ? `${usdpkr.changePercent >= 0 ? '+' : ''}${usdpkr.changePercent.toFixed(2)}%`
          : null,
      asOf: usdpkr.asOf,
    });
  }

  if (brent.price !== null) {
    items.push({
      id: 'BZ=F',
      label: 'Brent Crude Oil',
      value: `$${brent.price.toFixed(2)}/bbl`,
      change:
        brent.changePercent !== null
          ? `${brent.changePercent >= 0 ? '+' : ''}${brent.changePercent.toFixed(2)}%`
          : null,
      asOf: brent.asOf,
    });
  }

  const fredConfigured = Boolean(serverConfig.fredApiKey);
  if (fredConfigured) {
    const [fedRate, cpi] = await Promise.all([
      fetchFredSeries('DFF'),
      fetchFredSeries('CPIAUCSL'),
    ]);
    if (fedRate) {
      items.push({
        id: 'DFF',
        label: 'US Fed Funds Rate (FRED)',
        value: `${Number(fedRate.value).toFixed(2)}%`,
        change: null,
        asOf: fedRate.date,
      });
    }
    if (cpi) {
      items.push({
        id: 'CPIAUCSL',
        label: 'US CPI Index (FRED)',
        value: Number(cpi.value).toFixed(2),
        change: null,
        asOf: cpi.date,
      });
    }
  }

  const summary: MacroSummary = {
    configured: fredConfigured,
    source: fredConfigured ? 'FRED + Yahoo Finance FX/Commodities' : 'Yahoo Finance FX/Commodities',
    note: fredConfigured
      ? 'FRED macroeconomic series active alongside FX & energy benchmarks.'
      : 'FRED_API_KEY is not configured; showing available FX & commodity quotes only.',
    items,
  };

  macroCache.set('macro_summary', summary);
  return summary;
}
