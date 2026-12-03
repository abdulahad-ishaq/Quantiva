import type { CandlePoint, TickerMetadata, TickerQuote } from '../../src/types/quantiva.ts';
import { LRUCache } from './cache.ts';
import { ALL_UNIVERSE_TICKERS, KSE100_INDEX, findTickerMetadata } from './psxUniverse.ts';

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

const quoteCache = new LRUCache<string, TickerQuote>(150, 120_000); // 2-minute TTL
const kseCache = new LRUCache<string, TickerQuote>(10, 300_000); // 5-minute TTL for KSE-100
const chartCache = new LRUCache<string, CandlePoint[]>(150, 180_000); // 3-minute TTL

interface YahooChartMeta {
  regularMarketPrice?: number;
  chartPreviousClose?: number;
  previousClose?: number;
  regularMarketDayHigh?: number;
  regularMarketDayLow?: number;
  regularMarketVolume?: number;
  regularMarketTime?: number;
  currency?: string;
}

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: YahooChartMeta;
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }>;
    error?: {
      code?: string;
      description?: string;
    };
  };
}

export function getPsxMarketStatus(): {
  exchange: 'PSX';
  isOpen: boolean;
  statusLabel: string;
  scheduleNote: string;
  karachiTime: string;
} {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const weekday = parts.find((p) => p.type === 'weekday')?.value || 'Mon';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value || '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value || '0');
  const totalMinutes = hour * 60 + minute;
  const karachiTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} PKT (${weekday})`;

  let isOpen = false;
  if (weekday === 'Mon' || weekday === 'Tue' || weekday === 'Wed' || weekday === 'Thu') {
    isOpen = totalMinutes >= 9 * 60 + 32 && totalMinutes <= 15 * 60 + 30;
  } else if (weekday === 'Fri') {
    const morning = totalMinutes >= 9 * 60 + 17 && totalMinutes <= 12 * 60;
    const afternoon = totalMinutes >= 14 * 60 + 32 && totalMinutes <= 16 * 60 + 30;
    isOpen = morning || afternoon;
  }

  return {
    exchange: 'PSX',
    isOpen,
    statusLabel: isOpen ? 'Scheduled Open' : 'Closed',
    scheduleNote: 'Schedule-based (PKT) · Quotes delayed ~15m via Yahoo Finance',
    karachiTime,
  };
}

export function computeSMA(closes: number[], period: number, index: number): number | null {
  if (index + 1 < period) {
    return null;
  }
  let sum = 0;
  for (let i = index - period + 1; i <= index; i++) {
    sum += closes[i];
  }
  return Number((sum / period).toFixed(4));
}

export function computeRSISeries(closes: number[], period = 14): Array<number | null> {
  const rsi: Array<number | null> = new Array(closes.length).fill(null);
  if (closes.length <= period) {
    return rsi;
  }

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const delta = closes[i] - closes[i - 1];
    if (delta >= 0) gainSum += delta;
    else lossSum += Math.abs(delta);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  rsi[period] = avgLoss === 0 ? 100 : Number((100 - 100 / (1 + avgGain / avgLoss)).toFixed(2));

  for (let i = period + 1; i < closes.length; i++) {
    const delta = closes[i] - closes[i - 1];
    const gain = delta > 0 ? delta : 0;
    const loss = delta < 0 ? Math.abs(delta) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    rsi[i] = avgLoss === 0 ? 100 : Number((100 - 100 / (1 + avgGain / avgLoss)).toFixed(2));
  }

  return rsi;
}

export function computeAnnualizedVolatility(closes: number[], window = 20): number | null {
  if (closes.length <= window) {
    return null;
  }
  const returns: number[] = [];
  for (let i = closes.length - window; i < closes.length; i++) {
    const prev = closes[i - 1];
    const curr = closes[i];
    if (prev > 0 && curr > 0) {
      returns.push(Math.log(curr / prev));
    }
  }
  if (returns.length < 2) {
    return null;
  }
  const mean = returns.reduce((acc, r) => acc + r, 0) / returns.length;
  const variance =
    returns.reduce((acc, r) => acc + (r - mean) ** 2, 0) / (returns.length - 1);
  return Number((Math.sqrt(variance) * Math.sqrt(252) * 100).toFixed(2));
}

async function fetchYahooChartRaw(
  yahooSymbol: string,
  range: string,
  interval = '1d'
): Promise<YahooChartResponse | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    yahooSymbol
  )}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!res.ok) {
      return null;
    }
    const json = (await res.json()) as YahooChartResponse;
    return json;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Direct PSX DPS fallback for KSE-100 index when Yahoo Finance blocks or returns no data.
 */
async function fetchKse100FromPsxFallback(): Promise<TickerQuote | null> {
  const endpoints = [
    'https://dps.psx.com.pk/indices',
    'https://dps.psx.com.pk/market-watch',
  ];

  for (const url of endpoints) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6500);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          Referer: 'https://dps.psx.com.pk/',
        },
      });
      if (!res.ok) continue;
      const html = await res.text();

      // Match KSE100 row values in PSX Data Portal HTML tables
      const kseRowMatch =
        html.match(/KSE100[\s\S]{0,600}?([\d,]+\.\d{2})[\s\S]{0,250}?(-?[\d,]+\.\d{2})[\s\S]{0,160}?(-?\d+\.\d{2})%/i) ||
        html.match(/KSE-?100[\s\S]{0,600}?(\d{2,3},\d{3}(?:\.\d{1,2})?)/i);

      if (kseRowMatch) {
        const price = Number(kseRowMatch[1].replace(/,/g, ''));
        if (Number.isFinite(price) && price > 1000) {
          const change =
            kseRowMatch[2] && Number.isFinite(Number(kseRowMatch[2].replace(/,/g, '')))
              ? Number(kseRowMatch[2].replace(/,/g, ''))
              : null;
          const changePercent =
            kseRowMatch[3] && Number.isFinite(Number(kseRowMatch[3]))
              ? Number(kseRowMatch[3])
              : null;
          const previousClose =
            change !== null ? Number((price - change).toFixed(2)) : null;

          return {
            ...KSE100_INDEX,
            dataStatus: 'DELAYED',
            source: 'PSX Data Portal (dps.psx.com.pk)',
            delayNotice: 'PSX Data Portal fallback feed',
            asOf: new Date().toISOString(),
            price,
            previousClose,
            change,
            changePercent,
            volume: null,
            dayHigh: null,
            dayLow: null,
            rsi14: null,
            volatility20d: null,
          };
        }
      }
    } catch {
      // Try next PSX endpoint
    } finally {
      clearTimeout(timeout);
    }
  }

  return null;
}

/**
 * Specialized KSE-100 fetcher with 5-minute cache, meta.regularMarketPrice /
 * meta.chartPreviousClose support for closed/weekend markets, and PSX fallback.
 */
export async function fetchKse100Quote(): Promise<TickerQuote> {
  const cached = kseCache.get('^KSE');
  if (cached) {
    return cached;
  }

  const raw = await fetchYahooChartRaw('^KSE', '5d', '1d');
  const result = raw?.chart?.result?.[0];
  const meta = result?.meta;

  if (meta && typeof meta.regularMarketPrice === 'number' && Number.isFinite(meta.regularMarketPrice)) {
    const price = Number(meta.regularMarketPrice.toFixed(2));
    const prevRaw =
      typeof meta.chartPreviousClose === 'number' && Number.isFinite(meta.chartPreviousClose)
        ? meta.chartPreviousClose
        : typeof meta.previousClose === 'number' && Number.isFinite(meta.previousClose)
          ? meta.previousClose
          : null;
    const previousClose = prevRaw !== null ? Number(prevRaw.toFixed(2)) : null;
    const change =
      previousClose !== null ? Number((price - previousClose).toFixed(2)) : null;
    const changePercent =
      previousClose && change !== null && previousClose > 0
        ? Number(((change / previousClose) * 100).toFixed(2))
        : null;

    const quote: TickerQuote = {
      ...KSE100_INDEX,
      dataStatus: 'DELAYED',
      source: 'Yahoo Finance (^KSE)',
      delayNotice: 'Delayed ~15m · Last close / regular market meta',
      asOf:
        typeof meta.regularMarketTime === 'number'
          ? new Date(meta.regularMarketTime * 1000).toISOString()
          : new Date().toISOString(),
      price,
      previousClose,
      change,
      changePercent,
      volume:
        typeof meta.regularMarketVolume === 'number' ? meta.regularMarketVolume : null,
      dayHigh:
        typeof meta.regularMarketDayHigh === 'number' ? meta.regularMarketDayHigh : null,
      dayLow:
        typeof meta.regularMarketDayLow === 'number' ? meta.regularMarketDayLow : null,
      rsi14: null,
      volatility20d: null,
    };

    kseCache.set('^KSE', quote, 300_000);
    return quote;
  }

  // Fallback directly to PSX Data Portal
  const psxFallback = await fetchKse100FromPsxFallback();
  if (psxFallback) {
    kseCache.set('^KSE', psxFallback, 300_000);
    return psxFallback;
  }

  return {
    ...KSE100_INDEX,
    dataStatus: 'UNAVAILABLE',
    source: 'Yahoo Finance (^KSE) / PSX DPS',
    delayNotice: 'Index feed unavailable from Yahoo Finance and PSX Data Portal',
    asOf: null,
    price: null,
    previousClose: null,
    change: null,
    changePercent: null,
    volume: null,
    dayHigh: null,
    dayLow: null,
    rsi14: null,
    volatility20d: null,
    unavailableReason:
      'Yahoo Finance (^KSE) and PSX Data Portal fallback did not return index data.',
  };
}

export async function fetchHistoricalCandles(
  symbol: string,
  range: '1mo' | '3mo' | '6mo' | '1y' | '2y' = '6mo'
): Promise<CandlePoint[]> {
  const meta = findTickerMetadata(symbol);
  const yahooSymbol = meta?.yahooSymbol || symbol.toUpperCase();
  const cacheKey = `${yahooSymbol}:${range}`;
  const cached = chartCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const raw = await fetchYahooChartRaw(yahooSymbol, range, '1d');
  const result = raw?.chart?.result?.[0];
  const timestamps = result?.timestamp;
  const quote = result?.indicators?.quote?.[0];

  if (!timestamps || !quote || !quote.close) {
    return [];
  }

  const points: CandlePoint[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const close = quote.close[i];
    const open = quote.open?.[i] ?? close;
    const high = quote.high?.[i] ?? close;
    const low = quote.low?.[i] ?? close;
    const volume = quote.volume?.[i] ?? 0;

    if (
      typeof close === 'number' &&
      Number.isFinite(close) &&
      typeof open === 'number' &&
      typeof high === 'number' &&
      typeof low === 'number'
    ) {
      const tsMs = timestamps[i] * 1000;
      const dateStr = new Date(tsMs).toISOString().slice(0, 10);
      points.push({
        date: dateStr,
        timestamp: tsMs,
        open: Number(open.toFixed(4)),
        high: Number(high.toFixed(4)),
        low: Number(low.toFixed(4)),
        close: Number(close.toFixed(4)),
        volume: typeof volume === 'number' && Number.isFinite(volume) ? volume : 0,
      });
    }
  }

  const closes = points.map((p) => p.close);
  const rsiSeries = computeRSISeries(closes, 14);
  const enriched = points.map((p, idx) => ({
    ...p,
    sma20: computeSMA(closes, 20, idx),
    sma50: computeSMA(closes, 50, idx),
    rsi14: rsiSeries[idx],
  }));

  if (enriched.length > 0) {
    chartCache.set(cacheKey, enriched);
  }

  return enriched;
}

export async function fetchTickerQuote(symbolOrMeta: string | TickerMetadata): Promise<TickerQuote> {
  const meta: TickerMetadata =
    typeof symbolOrMeta === 'string'
      ? findTickerMetadata(symbolOrMeta) || {
          symbol: symbolOrMeta.toUpperCase(),
          yahooSymbol: symbolOrMeta.toUpperCase(),
          name: symbolOrMeta.toUpperCase(),
          exchange: symbolOrMeta.toUpperCase().endsWith('.KA') ? 'PSX' : 'GLOBAL',
          sector: 'Unclassified',
          currency: symbolOrMeta.toUpperCase().endsWith('.KA') ? 'PKR' : 'USD',
          shariahCompliant: null,
          cpecRelated: false,
        }
      : symbolOrMeta;

  if (meta.symbol === '^KSE' || meta.symbol === '^KSE100') {
    return fetchKse100Quote();
  }

  const cached = quoteCache.get(meta.symbol);
  if (cached) {
    return cached;
  }

  const raw = await fetchYahooChartRaw(meta.yahooSymbol, '3mo', '1d');
  const chartResult = raw?.chart?.result?.[0];
  const chartMeta = chartResult?.meta;
  const candles = await fetchHistoricalCandles(meta.symbol, '3mo');

  if (candles.length === 0) {
    // Weekend / market-closed fallback via meta.regularMarketPrice & meta.chartPreviousClose
    if (
      chartMeta &&
      typeof chartMeta.regularMarketPrice === 'number' &&
      Number.isFinite(chartMeta.regularMarketPrice)
    ) {
      const price = Number(chartMeta.regularMarketPrice.toFixed(4));
      const previousClose =
        typeof chartMeta.chartPreviousClose === 'number'
          ? Number(chartMeta.chartPreviousClose.toFixed(4))
          : typeof chartMeta.previousClose === 'number'
            ? Number(chartMeta.previousClose.toFixed(4))
            : null;
      const change =
        previousClose !== null ? Number((price - previousClose).toFixed(4)) : null;
      const changePercent =
        previousClose && change !== null && previousClose > 0
          ? Number(((change / previousClose) * 100).toFixed(2))
          : null;

      const metaQuote: TickerQuote = {
        symbol: meta.symbol,
        name: meta.name,
        exchange: meta.exchange,
        sector: meta.sector,
        currency: meta.currency,
        shariahCompliant: meta.shariahCompliant,
        cpecRelated: meta.cpecRelated,
        isIndex: meta.isIndex,
        dataStatus: 'DELAYED',
        source: 'Yahoo Finance',
        delayNotice: 'Delayed ~15m · Last close / regular market meta',
        asOf:
          typeof chartMeta.regularMarketTime === 'number'
            ? new Date(chartMeta.regularMarketTime * 1000).toISOString()
            : new Date().toISOString(),
        price,
        previousClose,
        change,
        changePercent,
        volume:
          typeof chartMeta.regularMarketVolume === 'number'
            ? chartMeta.regularMarketVolume
            : null,
        dayHigh:
          typeof chartMeta.regularMarketDayHigh === 'number'
            ? chartMeta.regularMarketDayHigh
            : null,
        dayLow:
          typeof chartMeta.regularMarketDayLow === 'number'
            ? chartMeta.regularMarketDayLow
            : null,
        rsi14: null,
        volatility20d: null,
      };
      quoteCache.set(meta.symbol, metaQuote);
      return metaQuote;
    }

    return {
      symbol: meta.symbol,
      name: meta.name,
      exchange: meta.exchange,
      sector: meta.sector,
      currency: meta.currency,
      shariahCompliant: meta.shariahCompliant,
      cpecRelated: meta.cpecRelated,
      isIndex: meta.isIndex,
      dataStatus: 'UNAVAILABLE',
      source: 'Yahoo Finance',
      delayNotice: 'Market feed unavailable for this symbol',
      asOf: null,
      price: null,
      previousClose: null,
      change: null,
      changePercent: null,
      volume: null,
      dayHigh: null,
      dayLow: null,
      rsi14: null,
      volatility20d: null,
      unavailableReason: 'Upstream market feed returned no quote data or timed out.',
    };
  }

  const latest = candles[candles.length - 1];
  const prev = candles.length >= 2 ? candles[candles.length - 2] : latest;
  const price = latest.close;
  const previousClose = prev.close;
  const change = Number((price - previousClose).toFixed(4));
  const changePercent =
    previousClose > 0 ? Number(((change / previousClose) * 100).toFixed(2)) : 0;
  const closes = candles.map((c) => c.close);

  const quote: TickerQuote = {
    symbol: meta.symbol,
    name: meta.name,
    exchange: meta.exchange,
    sector: meta.sector,
    currency: meta.currency,
    shariahCompliant: meta.shariahCompliant,
    cpecRelated: meta.cpecRelated,
    isIndex: meta.isIndex,
    dataStatus: 'DELAYED',
    source: 'Yahoo Finance',
    delayNotice: 'Delayed ~15m · Daily close / regular market feed',
    asOf: new Date(latest.timestamp).toISOString(),
    price,
    previousClose,
    change,
    changePercent,
    volume: latest.volume,
    dayHigh: latest.high,
    dayLow: latest.low,
    rsi14: latest.rsi14 ?? null,
    volatility20d: computeAnnualizedVolatility(closes, 20),
  };

  quoteCache.set(meta.symbol, quote);
  return quote;
}

export async function fetchAllUniverseQuotes(concurrency = 6): Promise<TickerQuote[]> {
  const results: TickerQuote[] = [];
  for (let i = 0; i < ALL_UNIVERSE_TICKERS.length; i += concurrency) {
    const batch = ALL_UNIVERSE_TICKERS.slice(i, i + concurrency);
    const batchQuotes = await Promise.all(batch.map((t) => fetchTickerQuote(t)));
    results.push(...batchQuotes);
  }
  return results;
}
