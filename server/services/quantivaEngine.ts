import type {
  AlphaSignal,
  BacktestEquityPoint,
  BacktestResult,
  BacktestStrategyConfig,
  CandlePoint,
  MarketRegime,
  NewsArticle,
  SentimentLabel,
  SignalDirection,
  TickerQuote,
} from '../../src/types/quantiva.ts';
import { serverConfig } from '../config/env.ts';
import { computeRSISeries, computeSMA } from './marketDataService.ts';

/**
 * 1. Trie-Based Geopolitical & Financial Keyword Detector
 */
interface KeywordMeta {
  phrase: string;
  polarity: number; // -1.0 to +1.0
  weight: number; // 1.0 to 3.0
  category: string;
}

class TrieNode {
  children = new Map<string, TrieNode>();
  terminal: KeywordMeta | null = null;
}

export class KeywordTrie {
  private readonly root = new TrieNode();

  constructor(entries: KeywordMeta[]) {
    for (const entry of entries) {
      this.insert(entry);
    }
  }

  private insert(meta: KeywordMeta): void {
    const words = meta.phrase.toLowerCase().split(/\s+/).filter(Boolean);
    let node = this.root;
    for (const word of words) {
      let next = node.children.get(word);
      if (!next) {
        next = new TrieNode();
        node.children.set(word, next);
      }
      node = next;
    }
    node.terminal = meta;
  }

  scan(text: string): KeywordMeta[] {
    const tokens = text
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
    const matches: KeywordMeta[] = [];
    const seen = new Set<string>();

    for (let i = 0; i < tokens.length; i++) {
      let node: TrieNode | undefined = this.root;
      for (let j = i; j < tokens.length; j++) {
        node = node.children.get(tokens[j]);
        if (!node) {
          break;
        }
        if (node.terminal && !seen.has(node.terminal.phrase)) {
          seen.add(node.terminal.phrase);
          matches.push(node.terminal);
        }
      }
    }
    return matches;
  }
}

export const QUANTIVA_KEYWORD_TRIE = new KeywordTrie([
  { phrase: 'rate cut', polarity: 0.75, weight: 2.4, category: 'Economy' },
  { phrase: 'interest rate cut', polarity: 0.8, weight: 2.5, category: 'Economy' },
  { phrase: 'imf approval', polarity: 0.85, weight: 2.8, category: 'Economy' },
  { phrase: 'imf tranche', polarity: 0.75, weight: 2.6, category: 'Economy' },
  { phrase: 'imf staff level', polarity: 0.8, weight: 2.6, category: 'Economy' },
  { phrase: 'cpec', polarity: 0.55, weight: 2.2, category: 'Geopolitics' },
  { phrase: 'record profit', polarity: 0.8, weight: 2.2, category: 'PSX' },
  { phrase: 'dividend', polarity: 0.55, weight: 1.7, category: 'PSX' },
  { phrase: 'rally', polarity: 0.65, weight: 1.8, category: 'PSX' },
  { phrase: 'surplus', polarity: 0.65, weight: 2.0, category: 'Economy' },
  { phrase: 'remittances', polarity: 0.55, weight: 1.8, category: 'Economy' },
  { phrase: 'foreign investment', polarity: 0.7, weight: 2.1, category: 'Economy' },
  { phrase: 'upgrade', polarity: 0.65, weight: 1.9, category: 'Economy' },
  { phrase: 'inflation eases', polarity: 0.7, weight: 2.1, category: 'Economy' },
  { phrase: 'oil discovery', polarity: 0.75, weight: 2.3, category: 'Energy' },
  { phrase: 'circular debt', polarity: -0.65, weight: 2.3, category: 'Energy' },
  { phrase: 'default risk', polarity: -0.9, weight: 3.0, category: 'Economy' },
  { phrase: 'downgrade', polarity: -0.8, weight: 2.5, category: 'Economy' },
  { phrase: 'sanctions', polarity: -0.75, weight: 2.6, category: 'Geopolitics' },
  { phrase: 'escalation', polarity: -0.8, weight: 2.7, category: 'Geopolitics' },
  { phrase: 'conflict', polarity: -0.7, weight: 2.4, category: 'Geopolitics' },
  { phrase: 'devaluation', polarity: -0.75, weight: 2.4, category: 'Economy' },
  { phrase: 'inflation surge', polarity: -0.75, weight: 2.3, category: 'Economy' },
  { phrase: 'rate hike', polarity: -0.7, weight: 2.3, category: 'Economy' },
  { phrase: 'gas shortage', polarity: -0.65, weight: 2.0, category: 'Energy' },
  { phrase: 'political instability', polarity: -0.75, weight: 2.4, category: 'Geopolitics' },
  { phrase: 'selloff', polarity: -0.75, weight: 2.1, category: 'Global markets' },
  { phrase: 'recession', polarity: -0.8, weight: 2.5, category: 'Global markets' },
  { phrase: 'tariff', polarity: -0.55, weight: 1.9, category: 'Geopolitics' },
  { phrase: 'state bank', polarity: 0.1, weight: 1.6, category: 'Banking' },
  { phrase: 'kse 100', polarity: 0.15, weight: 1.9, category: 'PSX' },
  { phrase: 'psx', polarity: 0.15, weight: 1.9, category: 'PSX' },
]);

/**
 * 2. Priority Queue (Binary Max-Heap) for Article Impact Ranking
 */
export class ArticlePriorityQueue {
  private readonly heap: NewsArticle[] = [];

  push(item: NewsArticle): void {
    this.heap.push(item);
    this.bubbleUp(this.heap.length - 1);
  }

  pop(): NewsArticle | undefined {
    if (this.heap.length === 0) return undefined;
    const top = this.heap[0];
    const last = this.heap.pop();
    if (this.heap.length > 0 && last) {
      this.heap[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  drain(limit = 50): NewsArticle[] {
    const out: NewsArticle[] = [];
    while (this.heap.length > 0 && out.length < limit) {
      const next = this.pop();
      if (next) out.push(next);
    }
    return out;
  }

  private bubbleUp(idx: number): void {
    while (idx > 0) {
      const parent = Math.floor((idx - 1) / 2);
      if (this.heap[parent].impactScore >= this.heap[idx].impactScore) break;
      [this.heap[parent], this.heap[idx]] = [this.heap[idx], this.heap[parent]];
      idx = parent;
    }
  }

  private sinkDown(idx: number): void {
    const len = this.heap.length;
    while (true) {
      const left = idx * 2 + 1;
      const right = idx * 2 + 2;
      let largest = idx;
      if (left < len && this.heap[left].impactScore > this.heap[largest].impactScore) {
        largest = left;
      }
      if (right < len && this.heap[right].impactScore > this.heap[largest].impactScore) {
        largest = right;
      }
      if (largest === idx) break;
      [this.heap[idx], this.heap[largest]] = [this.heap[largest], this.heap[idx]];
      idx = largest;
    }
  }
}

/**
 * 3. Binary Search for Chronological Date Alignment (No Look-Ahead Bias)
 * Finds the latest news sentiment index strictly at or before candleTimestamp.
 */
export function alignSeriesByDate(
  sortedArticles: Array<{ timestamp: number; sentimentScore: number }>,
  candleTimestamp: number,
  lookbackMs = 7 * 24 * 60 * 60 * 1000
): number | null {
  if (sortedArticles.length === 0) return null;

  let lo = 0;
  let hi = sortedArticles.length - 1;
  let rightBound = -1;

  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (sortedArticles[mid].timestamp <= candleTimestamp) {
      rightBound = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (rightBound === -1) return null;

  const minTime = candleTimestamp - lookbackMs;
  let sum = 0;
  let count = 0;
  for (let i = rightBound; i >= 0; i--) {
    if (sortedArticles[i].timestamp < minTime) break;
    sum += sortedArticles[i].sentimentScore;
    count++;
  }

  return count > 0 ? Number((sum / count).toFixed(3)) : null;
}

/**
 * 4. 60-Day Sliding Window & Crisis Volatility Detection
 */
export function extractSlidingWindowFeatures(candles: CandlePoint[]) {
  const window = candles.slice(-60);
  if (window.length < 15) {
    return {
      windowLength: window.length,
      momentum20d: 0,
      trendSlope: 0,
      crisisMode: false,
      latestRsi: null as number | null,
      latestSma20: null as number | null,
      latestSma50: null as number | null,
      maxDailyDropPct: 0,
    };
  }

  const latest = window[window.length - 1];
  const prev20 = window[Math.max(0, window.length - 21)];
  const momentum20d = prev20.close > 0 ? (latest.close - prev20.close) / prev20.close : 0;

  let maxDailyDropPct = 0;
  for (let i = Math.max(1, window.length - 10); i < window.length; i++) {
    const prevClose = window[i - 1].close;
    if (prevClose > 0) {
      const drop = ((window[i].close - prevClose) / prevClose) * 100;
      if (drop < maxDailyDropPct) maxDailyDropPct = drop;
    }
  }

  const sma20 = latest.sma20 ?? latest.close;
  const sma50 = latest.sma50 ?? sma20;
  const trendSlope = sma50 > 0 ? (sma20 - sma50) / sma50 : 0;

  return {
    windowLength: window.length,
    momentum20d,
    trendSlope,
    crisisMode: maxDailyDropPct <= -4.5,
    latestRsi: latest.rsi14 ?? null,
    latestSma20: latest.sma20 ?? null,
    latestSma50: latest.sma50 ?? null,
    maxDailyDropPct: Number(maxDailyDropPct.toFixed(2)),
  };
}

export function isRemoteBiLstmConnected(): boolean {
  return Boolean(serverConfig.quantivaModelUrl);
}

/**
 * Generates an AlphaSignal from real candles & real ingested news.
 * Clearly distinguishes Quantitative Baseline vs Remote Quantiva BiLSTM Model.
 */
export function generateTickerSignal(
  quote: TickerQuote,
  candles: CandlePoint[],
  articles: NewsArticle[]
): AlphaSignal {
  const nowIso = new Date().toISOString();

  if (quote.dataStatus === 'UNAVAILABLE' || candles.length < 20) {
    return {
      symbol: quote.symbol,
      direction: 'FLAT',
      alphaScore: 0,
      confidence: 0,
      regime: 'Neutral',
      sentiment: 'Neutral',
      sentimentScore: 0,
      crisisMode: false,
      engineSource: 'UNAVAILABLE',
      generatedAt: nowIso,
      contributingFactors: ['Insufficient historical market data from upstream feed'],
      modelNote: 'Signal unavailable because market candles could not be retrieved.',
    };
  }

  const features = extractSlidingWindowFeatures(candles);
  const relevantArticles = articles.filter(
    (a) =>
      a.relatedTickers.includes(quote.symbol) ||
      a.relatedSectors.includes(quote.sector) ||
      a.categories.includes('PSX') ||
      a.categories.includes('Economy')
  );

  const avgSentiment =
    relevantArticles.length > 0
      ? relevantArticles.reduce((acc, a) => acc + a.sentimentScore, 0) / relevantArticles.length
      : 0;

  const sentimentLabel: SentimentLabel =
    avgSentiment >= 0.12 ? 'Positive' : avgSentiment <= -0.12 ? 'Negative' : 'Neutral';

  const trendComponent = Math.max(-0.45, Math.min(0.45, features.trendSlope * 6));
  const momentumComponent = Math.max(-0.35, Math.min(0.35, features.momentum20d * 2.5));
  const rsiComponent =
    features.latestRsi !== null
      ? features.latestRsi < 32
        ? 0.18
        : features.latestRsi > 72
          ? -0.18
          : 0
      : 0;
  const sentimentComponent = Math.max(-0.25, Math.min(0.25, avgSentiment * 0.35));

  const rawAlpha = trendComponent + momentumComponent + rsiComponent + sentimentComponent;
  const alphaScore = Number(Math.max(-1, Math.min(1, rawAlpha)).toFixed(3));

  const direction: SignalDirection =
    alphaScore >= 0.15 ? 'LONG' : alphaScore <= -0.15 ? 'SHORT' : 'FLAT';

  const regime: MarketRegime =
    features.trendSlope > 0.012 && features.momentum20d > 0
      ? 'Bull'
      : features.trendSlope < -0.012 && features.momentum20d < 0
        ? 'Bear'
        : 'Neutral';

  const volatilityCrisis = (quote.volatility20d ?? 0) >= 38;
  const crisisMode = features.crisisMode || volatilityCrisis || avgSentiment <= -0.55;

  const confidence = Number(
    Math.min(0.92, Math.max(0.25, 0.35 + Math.abs(alphaScore) * 0.55)).toFixed(2)
  );

  const factors: string[] = [];
  if (features.latestSma20 !== null && features.latestSma50 !== null) {
    factors.push(
      `SMA-20 (${features.latestSma20.toFixed(2)}) vs SMA-50 (${features.latestSma50.toFixed(2)})`
    );
  }
  if (features.latestRsi !== null) {
    factors.push(`RSI-14 at ${features.latestRsi.toFixed(1)}`);
  }
  factors.push(`20D price momentum ${(features.momentum20d * 100).toFixed(2)}%`);
  if (relevantArticles.length > 0) {
    factors.push(
      `News lexicon sentiment ${avgSentiment >= 0 ? '+' : ''}${avgSentiment.toFixed(2)} across ${relevantArticles.length} headlines`
    );
  }
  if (crisisMode) {
    factors.push('Elevated volatility / Crisis Mode guard active');
  }

  return {
    symbol: quote.symbol,
    direction,
    alphaScore,
    confidence,
    regime,
    sentiment: sentimentLabel,
    sentimentScore: Number(avgSentiment.toFixed(3)),
    crisisMode,
    engineSource: 'QUANTIVA_QUANT_BASELINE',
    generatedAt: nowIso,
    contributingFactors: factors,
    modelNote: isRemoteBiLstmConnected()
      ? 'Remote BiLSTM inference endpoint configured.'
      : 'Quantitative technical + RSS lexicon baseline active (Python BiLSTM server not connected).',
  };
}

/**
 * 5. Chronological Walk-Forward Backtest (Zero Look-Ahead Bias)
 * Signals computed on bar t-1 close execute at bar t close with transaction costs.
 */
export function runChronologicalBacktest(
  config: BacktestStrategyConfig,
  candles: CandlePoint[],
  currency: 'PKR' | 'USD'
): BacktestResult {
  if (config.strategy === 'QUANTIVA_BILSTM' && !isRemoteBiLstmConnected()) {
    return {
      available: false,
      unavailableReason:
        'Quantiva Neural BiLSTM backtesting engine is not connected. Set QUANTIVA_MODEL_URL on the backend server to evaluate neural alpha strategies, or select a quantitative baseline strategy (SMA Crossover, RSI Mean Reversion, Volatility Regime).',
      symbol: config.symbol,
      strategy: config.strategy,
      currency,
      periodStart: config.startDate,
      periodEnd: config.endDate,
      tradingDays: 0,
      metrics: {
        totalReturnPct: 0,
        benchmarkReturnPct: 0,
        sharpeRatio: 0,
        maxDrawdownPct: 0,
        winRatePct: 0,
        tradeCount: 0,
        rmse: null,
      },
      equityCurve: [],
      validationNote: 'Remote neural inference endpoint unavailable.',
    };
  }

  const filtered = candles.filter(
    (c) => c.date >= config.startDate && c.date <= config.endDate
  );

  if (filtered.length < 30) {
    return {
      available: false,
      unavailableReason:
        'Fewer than 30 trading days of historical market data exist in the selected date range.',
      symbol: config.symbol,
      strategy: config.strategy,
      currency,
      periodStart: config.startDate,
      periodEnd: config.endDate,
      tradingDays: filtered.length,
      metrics: {
        totalReturnPct: 0,
        benchmarkReturnPct: 0,
        sharpeRatio: 0,
        maxDrawdownPct: 0,
        winRatePct: 0,
        tradeCount: 0,
        rmse: null,
      },
      equityCurve: [],
      validationNote: 'Insufficient historical observations for chronological validation.',
    };
  }

  const closes = filtered.map((c) => c.close);
  const rsi14 = computeRSISeries(closes, 14);
  const feeRate = config.transactionCostBps / 10_000;
  const alloc = config.positionSizePct / 100;

  let strategyEquity = config.initialCapital;
  let benchmarkEquity = config.initialCapital;
  let peakEquity = strategyEquity;
  let maxDrawdownPct = 0;
  let prevPosition = 0;
  let tradeCount = 0;
  let winningTradeDays = 0;
  let activeTradeDays = 0;
  const dailyReturns: number[] = [];
  const equityCurve: BacktestEquityPoint[] = [];

  for (let t = 1; t < filtered.length; t++) {
    const sma20Prev = computeSMA(closes, 20, t - 1);
    const sma50Prev = computeSMA(closes, 50, t - 1);
    const rsiPrev = rsi14[t - 1];

    let targetPosition = prevPosition;
    if (config.strategy === 'SMA_CROSSOVER') {
      if (sma20Prev !== null && sma50Prev !== null) {
        targetPosition = sma20Prev > sma50Prev ? 1 : 0;
      } else {
        targetPosition = 0;
      }
    } else if (config.strategy === 'RSI_MEAN_REVERSION') {
      if (rsiPrev !== null) {
        if (rsiPrev < 35) targetPosition = 1;
        else if (rsiPrev > 65) targetPosition = 0;
      }
    } else if (config.strategy === 'VOLATILITY_REGIME') {
      if (t >= 21) {
        const rets: number[] = [];
        for (let k = t - 20; k < t; k++) {
          rets.push(Math.log(closes[k] / closes[k - 1]));
        }
        const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
        const vol =
          Math.sqrt(
            rets.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, rets.length - 1)
          ) * Math.sqrt(252);
        const trendUp = sma20Prev !== null ? closes[t - 1] >= sma20Prev : true;
        targetPosition = vol < 0.35 && trendUp ? 1 : 0;
      }
    }

    const turnover = Math.abs(targetPosition - prevPosition);
    if (turnover > 0) {
      tradeCount++;
    }

    const assetRet = closes[t - 1] > 0 ? (closes[t] - closes[t - 1]) / closes[t - 1] : 0;
    const netStratRet = targetPosition * alloc * assetRet - turnover * alloc * feeRate;

    strategyEquity *= 1 + netStratRet;
    benchmarkEquity *= 1 + assetRet;
    dailyReturns.push(netStratRet);

    if (targetPosition > 0) {
      activeTradeDays++;
      if (netStratRet > 0) winningTradeDays++;
    }

    if (strategyEquity > peakEquity) peakEquity = strategyEquity;
    const drawdownPct = peakEquity > 0 ? ((strategyEquity - peakEquity) / peakEquity) * 100 : 0;
    if (drawdownPct < maxDrawdownPct) maxDrawdownPct = drawdownPct;

    equityCurve.push({
      date: filtered[t].date,
      strategyEquity: Number(strategyEquity.toFixed(2)),
      benchmarkEquity: Number(benchmarkEquity.toFixed(2)),
      drawdownPct: Number(drawdownPct.toFixed(2)),
      position: targetPosition,
    });

    prevPosition = targetPosition;
  }

  const totalReturnPct = Number(
    (((strategyEquity - config.initialCapital) / config.initialCapital) * 100).toFixed(2)
  );
  const benchmarkReturnPct = Number(
    (((benchmarkEquity - config.initialCapital) / config.initialCapital) * 100).toFixed(2)
  );

  const meanRet =
    dailyReturns.reduce((acc, r) => acc + r, 0) / Math.max(1, dailyReturns.length);
  const stdRet = Math.sqrt(
    dailyReturns.reduce((acc, r) => acc + (r - meanRet) ** 2, 0) /
      Math.max(1, dailyReturns.length - 1)
  );
  const sharpeRatio = stdRet > 0 ? Number(((meanRet / stdRet) * Math.sqrt(252)).toFixed(2)) : 0;
  const winRatePct =
    activeTradeDays > 0 ? Number(((winningTradeDays / activeTradeDays) * 100).toFixed(1)) : 0;

  return {
    available: true,
    symbol: config.symbol,
    strategy: config.strategy,
    currency,
    periodStart: filtered[0].date,
    periodEnd: filtered[filtered.length - 1].date,
    tradingDays: filtered.length,
    metrics: {
      totalReturnPct,
      benchmarkReturnPct,
      sharpeRatio,
      maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
      winRatePct,
      tradeCount,
      rmse: null,
    },
    equityCurve,
    validationNote:
      'Strict chronological t-1 signal execution on historical Yahoo Finance daily closes. Transaction costs deducted per turnover event; zero look-ahead bias.',
  };
}
