import { Router } from 'express';
import { z } from 'zod';
import { tickerSymbolSchema } from '../../src/lib/validation.ts';
import type { MarketOverviewPayload, MarketRegime, TickerWithSignal } from '../../src/types/quantiva.ts';
import { fetchMacroIndicators } from '../services/macroService.ts';
import {
  fetchAllUniverseQuotes,
  fetchHistoricalCandles,
  fetchTickerQuote,
  getPsxMarketStatus,
} from '../services/marketDataService.ts';
import { fetchIntelligenceFeed } from '../services/newsService.ts';
import {
  alignSeriesByDate,
  generateTickerSignal,
  isRemoteBiLstmConnected,
} from '../services/quantivaEngine.ts';

export const marketRouter = Router();

const rangeSchema = z.enum(['1mo', '3mo', '6mo', '1y', '2y']).default('3mo');

marketRouter.get('/overview', async (_req, res, next) => {
  try {
    const [quotes, feedData, macroIndicators] = await Promise.all([
      fetchAllUniverseQuotes(6),
      fetchIntelligenceFeed(),
      fetchMacroIndicators(),
    ]);

    const kse100 =
      quotes.find((q) => q.symbol === '^KSE' || q.symbol === '^KSE100') || null;
    const psxEquities = quotes.filter((q) => q.exchange === 'PSX' && !q.isIndex);

    const universeSignals: TickerWithSignal[] = await Promise.all(
      quotes
        .filter((q) => !q.isIndex)
        .map(async (quote) => {
          const candles =
            quote.dataStatus === 'UNAVAILABLE'
              ? []
              : await fetchHistoricalCandles(quote.symbol, '3mo');
          const signal = generateTickerSignal(quote, candles, feedData.articles);
          return { quote, signal };
        })
    );

    const psxWithSignals = universeSignals.filter((u) => u.quote.exchange === 'PSX');

    let advancers = 0;
    let decliners = 0;
    let unchanged = 0;
    let unavailable = 0;

    for (const q of psxEquities) {
      if (q.dataStatus === 'UNAVAILABLE' || q.changePercent === null) {
        unavailable++;
      } else if (q.changePercent > 0.05) {
        advancers++;
      } else if (q.changePercent < -0.05) {
        decliners++;
      } else {
        unchanged++;
      }
    }

    const sectorMap = new Map<string, { sum: number; count: number; total: number }>();
    for (const q of psxEquities) {
      const entry = sectorMap.get(q.sector) || { sum: 0, count: 0, total: 0 };
      entry.total++;
      if (q.changePercent !== null && q.dataStatus !== 'UNAVAILABLE') {
        entry.sum += q.changePercent;
        entry.count++;
      }
      sectorMap.set(q.sector, entry);
    }

    const sectorPerformance = Array.from(sectorMap.entries())
      .map(([sector, stats]) => ({
        sector,
        avgChangePercent: stats.count > 0 ? Number((stats.sum / stats.count).toFixed(2)) : null,
        tickerCount: stats.total,
      }))
      .sort((a, b) => (b.avgChangePercent ?? -999) - (a.avgChangePercent ?? -999));

    const validMovers = psxWithSignals.filter(
      (item) => item.quote.changePercent !== null && item.quote.dataStatus !== 'UNAVAILABLE'
    );

    const topGainers = [...validMovers]
      .sort((a, b) => (b.quote.changePercent ?? 0) - (a.quote.changePercent ?? 0))
      .slice(0, 5);

    const topLosers = [...validMovers]
      .sort((a, b) => (a.quote.changePercent ?? 0) - (b.quote.changePercent ?? 0))
      .slice(0, 5);

    const regimeCounts: Record<MarketRegime, number> = { Bull: 0, Bear: 0, Neutral: 0 };
    for (const item of psxWithSignals) {
      regimeCounts[item.signal.regime]++;
    }
    const dominantRegime: MarketRegime =
      regimeCounts.Bull >= regimeCounts.Bear && regimeCounts.Bull >= regimeCounts.Neutral
        ? 'Bull'
        : regimeCounts.Bear >= regimeCounts.Neutral
          ? 'Bear'
          : 'Neutral';

    const avgMarketSentiment =
      feedData.articles.length > 0
        ? Number(
            (
              feedData.articles.reduce((acc, a) => acc + a.sentimentScore, 0) /
              feedData.articles.length
            ).toFixed(3)
          )
        : 0;

    const payload: MarketOverviewPayload = {
      marketStatus: getPsxMarketStatus(),
      kse100,
      breadth: { advancers, decliners, unchanged, unavailable },
      sectorPerformance,
      topGainers,
      topLosers,
      universe: universeSignals,
      dominantRegime,
      marketSentiment: {
        label:
          avgMarketSentiment >= 0.12
            ? 'Positive'
            : avgMarketSentiment <= -0.12
              ? 'Negative'
              : 'Neutral',
        score: avgMarketSentiment,
        crisisMode:
          avgMarketSentiment <= -0.45 || psxWithSignals.some((x) => x.signal.crisisMode),
        articleCount: feedData.articles.length,
      },
      macroIndicators,
      modelStatus: {
        bilstmConnected: isRemoteBiLstmConnected(),
        activeEngine: isRemoteBiLstmConnected()
          ? 'Quantiva BiLSTM + Cross-Modal Fusion'
          : 'Quantiva Quantitative Baseline (Technical + Trie Lexicon)',
        note: isRemoteBiLstmConnected()
          ? 'Connected to external Quantiva Python inference service.'
          : 'Python BiLSTM neural model service (QUANTIVA_MODEL_URL) is not connected; displaying deterministic technical and RSS lexicon signals.',
      },
      fetchedAt: new Date().toISOString(),
    };

    res.json(payload);
  } catch (err) {
    next(err);
  }
});

async function handleStockDetail(
  symbolRaw: string,
  rangeRaw: unknown
): Promise<
  | { status: 400; error: string }
  | {
      status: 200;
      body: Record<string, unknown>;
    }
> {
  const symbolParsed = tickerSymbolSchema.safeParse(symbolRaw);
  if (!symbolParsed.success) {
    return { status: 400, error: 'Invalid ticker symbol parameter.' };
  }

  const rangeParsed = rangeSchema.safeParse(rangeRaw);
  if (!rangeParsed.success) {
    return { status: 400, error: 'Invalid date range parameter.' };
  }

  const symbol = symbolParsed.data;
  const range = rangeParsed.data;

  const [quote, candles, feedData, macroIndicators] = await Promise.all([
    fetchTickerQuote(symbol),
    fetchHistoricalCandles(symbol, range),
    fetchIntelligenceFeed(),
    fetchMacroIndicators(),
  ]);

  const sortedNewsForAlignment = [...feedData.articles]
    .filter(
      (a) =>
        a.relatedTickers.includes(symbol) ||
        a.relatedSectors.includes(quote.sector) ||
        a.categories.includes('PSX') ||
        a.categories.includes('Economy')
    )
    .map((a) => ({
      timestamp: new Date(a.publishedAt).getTime(),
      sentimentScore: a.sentimentScore,
    }))
    .sort((a, b) => a.timestamp - b.timestamp);

  const alignedCandles = candles.map((c) => ({
    ...c,
    sentimentScore: alignSeriesByDate(sortedNewsForAlignment, c.timestamp),
  }));

  const signal = generateTickerSignal(quote, alignedCandles, feedData.articles);
  const relatedNews = feedData.articles
    .filter(
      (a) =>
        a.relatedTickers.includes(symbol) ||
        a.relatedSectors.includes(quote.sector) ||
        (quote.exchange === 'PSX' && a.categories.includes('PSX'))
    )
    .slice(0, 12);

  return {
    status: 200,
    body: {
      quote,
      candles: alignedCandles,
      signal,
      relatedNews,
      macroIndicators,
    },
  };
}

marketRouter.get('/ticker/:symbol', async (req, res, next) => {
  try {
    const out = await handleStockDetail(req.params.symbol, req.query.range);
    if (out.status !== 200) {
      res.status(out.status).json({ error: out.error });
      return;
    }
    res.json(out.body);
  } catch (err) {
    next(err);
  }
});

marketRouter.get('/stocks/:symbol', async (req, res, next) => {
  try {
    const out = await handleStockDetail(req.params.symbol, req.query.range);
    if (out.status !== 200) {
      res.status(out.status).json({ error: out.error });
      return;
    }
    res.json(out.body);
  } catch (err) {
    next(err);
  }
});

const newsQuerySchema = z.object({
  category: z.string().trim().max(40).optional(),
  search: z.string().trim().max(120).optional(),
  sort: z.enum(['impact', 'newest']).default('impact'),
  page: z.coerce.number().int().min(1).max(20).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(15),
});

export async function handleNewsQuery(queryObj: unknown) {
  const parsed = newsQuerySchema.safeParse(queryObj);
  if (!parsed.success) {
    return { status: 400 as const, error: 'Invalid news query parameters.' };
  }

  const { category, search, sort, page, limit } = parsed.data;
  const feed = await fetchIntelligenceFeed();
  let items = [...feed.articles];

  if (category && category !== 'All') {
    items = items.filter((a) => a.categories.includes(category));
  }

  if (search) {
    const q = search.toLowerCase();
    items = items.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.source.toLowerCase().includes(q) ||
        a.relatedTickers.some((t) => t.toLowerCase().includes(q))
    );
  }

  if (sort === 'newest') {
    items.sort(
      (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
    );
  } else {
    items.sort((a, b) => b.impactScore - a.impactScore);
  }

  const total = items.length;
  const start = (page - 1) * limit;
  const paged = items.slice(start, start + limit);

  return {
    status: 200 as const,
    body: {
      articles: paged,
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      feedStatus: feed.feedStatus,
      fetchedAt: new Date().toISOString(),
    },
  };
}

marketRouter.get('/news', async (req, res, next) => {
  try {
    const out = await handleNewsQuery(req.query);
    if (out.status !== 200) {
      res.status(out.status).json({ error: out.error });
      return;
    }
    res.json(out.body);
  } catch (err) {
    next(err);
  }
});
