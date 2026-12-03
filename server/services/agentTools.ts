import { Type, type FunctionDeclaration } from '@google/genai';
import { z } from 'zod';
import type {
  AgentSourceReference,
  NewsArticle,
  StructuredInvestigationReport,
  TickerQuote,
  ToolExecutionTrace,
} from '../../src/types/quantiva.ts';
import {
  DEMO_BANNER_LABEL,
  DEMO_MACRO_SUMMARY,
  DEMO_NEWS_ARTICLES,
  DEMO_QUOTES,
  getDemoCandles,
} from './demoDataProvider.ts';
import { logEvent } from './logger.ts';
import { fetchMacroIndicators } from './macroService.ts';
import {
  fetchAllUniverseQuotes,
  fetchHistoricalCandles,
  fetchKse100Quote,
  fetchTickerQuote,
  getPsxMarketStatus,
} from './marketDataService.ts';
import { fetchIntelligenceFeed } from './newsService.ts';
import { ALL_UNIVERSE_TICKERS, PSX_EQUITIES } from './psxUniverse.ts';

export interface ToolRuntimeContext {
  demoMode: boolean;
  traces: ToolExecutionTrace[];
  sources: Map<string, AgentSourceReference>;
  limitations: Set<string>;
}

/**
 * Sanitizes untrusted external text (RSS headlines/summaries) before inserting into LLM context
 * to prevent prompt injection attacks.
 */
export function sanitizeUntrustedText(text: string, maxLen = 360): string {
  return text
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/<\/?(system|instruction|assistant|user|tool|function)[^>]*>/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function registerSource(ctx: ToolRuntimeContext, ref: AgentSourceReference): void {
  const key = `${ref.publisher}:${ref.title}:${ref.url || ''}`;
  if (!ctx.sources.has(key)) {
    ctx.sources.set(key, ref);
  }
}

// --- Zod Schemas for Strict Tool Input Validation ---
const marketOverviewArgsSchema = z.object({
  focus: z.enum(['summary', 'sectors', 'movers', 'full']).default('summary'),
});

const stockDataArgsSchema = z.object({
  symbol: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9.=^-]{1,16}$/, 'Invalid ticker symbol'),
  range: z.enum(['1mo', '3mo', '6mo', '1y', '2y']).default('3mo'),
});

const searchNewsArgsSchema = z.object({
  query: z.string().trim().max(120).default(''),
  sector: z.string().trim().max(60).optional(),
  limit: z.coerce.number().int().min(1).max(15).default(8),
});

const economicIndicatorsArgsSchema = z.object({
  indicators: z
    .array(
      z.enum([
        'USD_PKR',
        'OIL_BRENT',
        'INTEREST_RATES',
        'INFLATION',
        'FX_RESERVES',
        'ALL',
      ])
    )
    .default(['ALL']),
});

const sectorImpactArgsSchema = z.object({
  driver: z.string().trim().min(2).max(200),
  sectors: z
    .array(z.string().trim().max(60))
    .max(8)
    .default([
      'Energy & E&P',
      'Energy & OMC',
      'Power & Utilities',
      'Banking',
      'Cement & Materials',
      'Fertilizer & Chemicals',
      'Technology',
    ]),
});

const historicalCompareArgsSchema = z.object({
  symbols: z
    .array(
      z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z0-9.=^-]{1,16}$/)
    )
    .min(1)
    .max(4)
    .default(['OGDC.KA', 'PKR=X', 'BZ=F']),
  lookback: z.enum(['6mo', '1y', '2y']).default('2y'),
});

const boundedText = (maxLen: number) =>
  z
    .string()
    .trim()
    .transform((val) => (val.length > maxLen ? `${val.slice(0, maxLen - 3)}...` : val));

const generateReportArgsSchema = z.object({
  executiveSummary: boundedText(2500).refine((s) => s.length >= 10, 'Executive summary required'),
  whatAgentInvestigated: z.array(boundedText(500)).min(1).max(12),
  marketAndEconomicContext: boundedText(4000).refine((s) => s.length >= 10, 'Market context required'),
  relevantNewsAndEvents: z
    .array(
      z.object({
        headline: boundedText(350),
        publisher: boundedText(160),
        publishedAt: boundedText(100),
        url: boundedText(500).optional(),
        takeaway: boundedText(800),
      })
    )
    .max(12)
    .default([]),
  potentiallyAffectedSectors: z
    .array(
      z.object({
        sector: boundedText(100),
        exposureDirection: z.enum(['Positive', 'Negative', 'Mixed', 'Monitor']),
        verifiedContext: boundedText(1000),
        analyticalMechanism: boundedText(1200),
        keyTickers: z.array(boundedText(24)).max(8).default([]),
      })
    )
    .max(12)
    .default([]),
  bullishConsiderations: z.array(boundedText(900)).max(10).default([]),
  bearishConsiderations: z.array(boundedText(900)).max(10).default([]),
  risksAndUncertainties: z.array(boundedText(900)).min(1).max(12),
});

// --- Sector Transmission Knowledge Base (Analytical Framework Only, Never Fabricated Stats) ---
const PSX_SECTOR_TRANSMISSION_GUIDE: Record<
  string,
  {
    fxDepreciationImpact: string;
    oilPriceSurgeImpact: string;
    rateHikeImpact: string;
    rateCutImpact: string;
    keyTickers: string[];
  }
> = {
  'Energy & E&P': {
    fxDepreciationImpact:
      'Analytical mechanism: Upstream E&P realizations are largely USD-linked/wellhead indexed, so PKR depreciation tends to lift local-currency revenue, though receivables/circular debt cash collection timing remains a critical offset.',
    oilPriceSurgeImpact:
      'Analytical mechanism: Higher international crude/Brent prices directly improve wellhead revenue formulas on oil & gas production, subject to cap on legacy gas pricing fields and circular debt buildup.',
    rateHikeImpact:
      'Analytical mechanism: Higher rates can raise discount rates, though cash-rich E&Ps with large short-term cash balances may earn higher treasury income.',
    rateCutImpact:
      'Analytical mechanism: Lower interest rates reduce economy-wide financing strain and can modestly support equity valuation multiples.',
    keyTickers: ['OGDC.KA', 'PPL.KA', 'MARI.KA', 'POL.KA'],
  },
  'Energy & OMC': {
    fxDepreciationImpact:
      'Analytical mechanism: Oil marketing companies face exchange-loss risks on imported refined products/open letters of credit if PKR depreciates prior to regulatory price pass-through.',
    oilPriceSurgeImpact:
      'Analytical mechanism: Rising global oil prices create short-term inventory gains when domestic retail prices revise upward, but increase working-capital financing needs and risk demand destruction or delayed subsidy settlements.',
    rateHikeImpact:
      'Analytical mechanism: Higher SBP policy rates raise short-term borrowing costs required to finance working capital tied up in receivables.',
    rateCutImpact:
      'Analytical mechanism: Policy rate cuts lower working-capital debt servicing costs for leveraged OMCs.',
    keyTickers: ['PSO.KA'],
  },
  'Power & Utilities': {
    fxDepreciationImpact:
      'Analytical mechanism: Tariff indexation often adjusts capacity payments to USD/PKR, yet sharp PKR weakness increases end-consumer tariffs, collection risk, and circular debt pressure.',
    oilPriceSurgeImpact:
      'Analytical mechanism: Higher imported fuel/RLNG costs push up generation tariffs, increasing grid affordability strain and circular debt arrears.',
    rateHikeImpact:
      'Analytical mechanism: Higher KIBOR rates increase debt servicing costs on overdue receivables and project loans.',
    rateCutImpact:
      'Analytical mechanism: Rate cuts reduce financing burdens and narrow circular-debt carry costs.',
    keyTickers: ['HUBC.KA', 'KEL.KA'],
  },
  Banking: {
    fxDepreciationImpact:
      'Analytical mechanism: Indirect exposure via sovereign macro stress, import letter-of-credit volumes, and potential borrower credit-quality pressure in import-dependent industries.',
    oilPriceSurgeImpact:
      'Analytical mechanism: Sustained oil spikes can widen Pakistan current-account and inflation pressures, delaying monetary easing or tightening credit conditions.',
    rateHikeImpact:
      'Analytical mechanism: Higher SBP policy rates generally widen Net Interest Margins (NIMs) on floating-rate T-bill/PIB investment books in the near term, though credit-loss provisions may rise.',
    rateCutImpact:
      'Analytical mechanism: Rate cuts compress yields on treasury holdings as assets reprice downward, partially offset by potential fixed-rate bond mark-to-market gains and stronger private credit demand.',
    keyTickers: ['MEBL.KA', 'MCB.KA', 'HBL.KA', 'UBL.KA', 'BAHL.KA'],
  },
  'Cement & Materials': {
    fxDepreciationImpact:
      'Analytical mechanism: Cement producers import coal and spare parts in USD while selling primarily in PKR locally, creating margin pressure when PKR weakens unless domestic bag prices adjust.',
    oilPriceSurgeImpact:
      'Analytical mechanism: Higher oil and global energy costs raise domestic freight, clinker transport, captive diesel/furnace backup costs, and international coal-freight parity.',
    rateHikeImpact:
      'Analytical mechanism: Elevated borrowing rates dampen private construction demand and raise finance costs for leveraged plants.',
    rateCutImpact:
      'Analytical mechanism: Lower SBP rates typically stimulate construction/real-estate activity and reduce debt-service expenses on expansion loans.',
    keyTickers: ['LUCK.KA', 'MLCF.KA', 'DGKC.KA'],
  },
  'Fertilizer & Chemicals': {
    fxDepreciationImpact:
      'Analytical mechanism: Imported DAP/inputs become costlier in PKR, though domestic urea pricing dynamics and gas-subsidy/feedstock policy dominate margins.',
    oilPriceSurgeImpact:
      'Analytical mechanism: Global energy tightness can push up international urea benchmarks, indirectly supporting domestic import-parity buffers while tightening gas allocation policy.',
    rateHikeImpact:
      'Analytical mechanism: Moderately negative for leveraged working capital; defensive cash generators are relatively insulated.',
    rateCutImpact:
      'Analytical mechanism: Supports farm/working-capital credit conditions and dividend yield relative appeal.',
    keyTickers: ['EFERT.KA', 'FFC.KA', 'ENGRO.KA'],
  },
  Technology: {
    fxDepreciationImpact:
      'Analytical mechanism: Export-oriented IT & software exporters bill predominantly in USD/foreign currency while paying domestic PKR payrolls, creating an analytical currency-translation tailwind during gradual PKR depreciation.',
    oilPriceSurgeImpact:
      'Analytical mechanism: Limited direct hydrocarbon cost sensitivity compared to industrials, though domestic macro/power-cost inflation can raise local operating overhead.',
    rateHikeImpact:
      'Analytical mechanism: Higher risk-free discount rates can compress growth equity multiples, while cash-net exporters face minimal domestic debt strain.',
    rateCutImpact:
      'Analytical mechanism: Lower discount rates support growth-sector valuation multiples.',
    keyTickers: ['SYS.KA', 'TRG.KA'],
  },
};

// --- Gemini Function Declarations (ADK-compatible tool interface) ---
export const AGENT_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'get_market_overview',
    description:
      'Retrieve current Pakistan Stock Exchange (PSX) KSE-100 index status, market session status, advance/decline breadth, sector average daily returns, and top movers. Always check this for broad PSX market questions.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        focus: {
          type: Type.STRING,
          description: 'Level of market overview detail: summary, sectors, movers, or full.',
          enum: ['summary', 'sectors', 'movers', 'full'],
        },
      },
    },
  },
  {
    name: 'get_stock_data',
    description:
      'Retrieve historical price candles (date, open, high, low, close, volume), current quote, RSI-14, SMA-20/50, and 20-day volatility for a specific PSX or global ticker (e.g., OGDC.KA, PSO.KA, SYS.KA, MEBL.KA, LUCK.KA, ^KSE, PKR=X, BZ=F).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        symbol: {
          type: Type.STRING,
          description: 'Ticker symbol such as OGDC.KA, PSO.KA, SYS.KA, MEBL.KA, ^KSE, PKR=X, BZ=F.',
        },
        range: {
          type: Type.STRING,
          description: 'Historical range window.',
          enum: ['1mo', '3mo', '6mo', '1y', '2y'],
        },
      },
      required: ['symbol'],
    },
  },
  {
    name: 'search_financial_news',
    description:
      'Search verified financial, economic, geopolitical, and PSX corporate RSS headlines from Dawn Business, Business Recorder, Al Jazeera, BBC Business, WSJ Markets, and optional GNews.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Keywords to search (e.g., "oil", "PKR", "SBP", "IMF", "OGDC", "circular debt"). Leave empty for top ranked headlines.',
        },
        sector: {
          type: Type.STRING,
          description: 'Optional sector/topic filter such as PSX, Economy, Energy, Banking, Geopolitics, Technology.',
        },
        limit: {
          type: Type.INTEGER,
          description: 'Maximum number of matching articles to return (1-15).',
        },
      },
    },
  },
  {
    name: 'get_economic_indicators',
    description:
      'Retrieve available macroeconomic indicators including USD/PKR exchange rate (PKR=X), Brent Crude Oil (BZ=F), and optional FRED series (US Fed Funds Rate, US CPI). Explicitly reports when Pakistan-specific indicators like SBP policy rate or SBP FX reserves have no live API configured.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        indicators: {
          type: Type.ARRAY,
          items: {
            type: Type.STRING,
            enum: [
              'USD_PKR',
              'OIL_BRENT',
              'INTEREST_RATES',
              'INFLATION',
              'FX_RESERVES',
              'ALL',
            ],
          },
          description: 'Macro indicators to retrieve.',
        },
      },
    },
  },
  {
    name: 'analyze_sector_impact',
    description:
      'Analyze how an economic driver or event (e.g., PKR depreciation, rising oil prices, SBP interest rate decision) transmits to PSX sectors, combining verified sector performance data with analytical transmission mechanisms.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        driver: {
          type: Type.STRING,
          description: 'Economic or market shock being analyzed (e.g., "PKR depreciation and Brent crude oil rise").',
        },
        sectors: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'PSX sectors to evaluate.',
        },
      },
      required: ['driver'],
    },
  },
  {
    name: 'compare_historical_events',
    description:
      'Analyze historical price candles (up to 2 years) for requested symbols or macro benchmarks (e.g., OGDC.KA, BZ=F, PKR=X) to observe past high-volatility periods, drawdowns, and empirical co-movements with explicit correlation-vs-causation caveats.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        symbols: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'List of 1-4 symbols to compare historically (e.g., ["OGDC.KA", "PSO.KA", "BZ=F", "PKR=X"]).',
        },
        lookback: {
          type: Type.STRING,
          enum: ['6mo', '1y', '2y'],
          description: 'Historical comparison lookback period.',
        },
      },
    },
  },
  {
    name: 'generate_intelligence_report',
    description:
      'Finalize and structure the complete evidence-backed financial intelligence report from retrieved tool observations. Call this as your final tool step once all necessary evidence has been gathered.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        executiveSummary: {
          type: Type.STRING,
          description: 'Concise, balanced executive summary grounded strictly in retrieved data.',
        },
        whatAgentInvestigated: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'List of investigation questions/sub-tasks executed.',
        },
        marketAndEconomicContext: {
          type: Type.STRING,
          description: 'Observed KSE-100, PSX breadth, FX, oil, and macro figures with exact timestamps and data status.',
        },
        relevantNewsAndEvents: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              headline: { type: Type.STRING },
              publisher: { type: Type.STRING },
              publishedAt: { type: Type.STRING },
              url: { type: Type.STRING },
              takeaway: { type: Type.STRING },
            },
            required: ['headline', 'publisher', 'publishedAt', 'takeaway'],
          },
          description: 'Verified news events returned by search_financial_news.',
        },
        potentiallyAffectedSectors: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              sector: { type: Type.STRING },
              exposureDirection: {
                type: Type.STRING,
                enum: ['Positive', 'Negative', 'Mixed', 'Monitor'],
              },
              verifiedContext: { type: Type.STRING },
              analyticalMechanism: { type: Type.STRING },
              keyTickers: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['sector', 'exposureDirection', 'verifiedContext', 'analyticalMechanism'],
          },
        },
        bullishConsiderations: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        bearishConsiderations: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        risksAndUncertainties: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
      },
      required: [
        'executiveSummary',
        'whatAgentInvestigated',
        'marketAndEconomicContext',
        'risksAndUncertainties',
      ],
    },
  },
];

export const AGENT_TOOL_DESCRIPTIONS = AGENT_FUNCTION_DECLARATIONS.map((decl) => ({
  name: decl.name,
  description: decl.description || '',
  parameters: decl.parameters,
}));

export async function executeAgentTool(
  toolName: string,
  rawArgs: unknown,
  step: number,
  ctx: ToolRuntimeContext
): Promise<{ output: Record<string, unknown>; structuredReportDraft?: Omit<StructuredInvestigationReport, 'sourcesAndTimestamps' | 'disclaimer'> }> {
  const startedAt = Date.now();
  const safeArgs =
    rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)
      ? (rawArgs as Record<string, unknown>)
      : {};

  try {
    if (toolName === 'get_market_overview') {
      const parsed = marketOverviewArgsSchema.parse(safeArgs);
      if (ctx.demoMode) {
        const demoList = Object.values(DEMO_QUOTES);
        const kse = DEMO_QUOTES['^KSE'];
        registerSource(ctx, {
          title: 'PSX Market Overview Snapshot',
          publisher: DEMO_BANNER_LABEL,
          timestamp: kse.asOf || new Date().toISOString(),
          dataType: 'DEMO',
        });

        const payload = {
          dataMode: 'DEMO',
          notice: DEMO_BANNER_LABEL,
          focus: parsed.focus,
          marketStatus: getPsxMarketStatus(),
          kse100: {
            symbol: kse.symbol,
            price: kse.price,
            changePercent: kse.changePercent,
            asOf: kse.asOf,
            source: DEMO_BANNER_LABEL,
            dataStatus: 'DEMO',
          },
          breadth: { advancers: 2, decliners: 3, unchanged: 0, unavailable: 0 },
          sampleEquities: demoList
            .filter((q) => !q.isIndex)
            .map((q) => ({
              symbol: q.symbol,
              name: q.name,
              sector: q.sector,
              price: q.price,
              changePercent: q.changePercent,
              currency: q.currency,
              asOf: q.asOf,
              dataStatus: 'DEMO',
            })),
        };

        ctx.traces.push({
          id: `trace_${step}_${toolName}`,
          step,
          toolName,
          whyCalled: `Retrieve PSX market overview (${parsed.focus}) in Demo Mode`,
          args: parsed,
          status: 'SUCCESS',
          durationMs: Date.now() - startedAt,
          timestamp: new Date().toISOString(),
          summary: `Loaded labeled demo KSE-100 (${kse.price}, ${kse.changePercent}%) and 5 sample PSX equities.`,
          source: DEMO_BANNER_LABEL,
          dataStatus: 'DEMO',
          rawOutput: payload,
        });
        return { output: payload };
      }

      const [kse100, quotes] = await Promise.all([
        fetchKse100Quote(),
        fetchAllUniverseQuotes(6),
      ]);
      const psxEquities = quotes.filter((q) => q.exchange === 'PSX' && !q.isIndex);

      let advancers = 0;
      let decliners = 0;
      let unchanged = 0;
      let unavailable = 0;
      const sectorMap = new Map<string, { sum: number; count: number; total: number }>();

      for (const q of psxEquities) {
        const entry = sectorMap.get(q.sector) || { sum: 0, count: 0, total: 0 };
        entry.total++;
        if (q.dataStatus === 'UNAVAILABLE' || q.changePercent === null) {
          unavailable++;
        } else {
          entry.sum += q.changePercent;
          entry.count++;
          if (q.changePercent > 0.05) advancers++;
          else if (q.changePercent < -0.05) decliners++;
          else unchanged++;
        }
        sectorMap.set(q.sector, entry);
      }

      const sectorPerformance = Array.from(sectorMap.entries()).map(([sector, s]) => ({
        sector,
        avgChangePercent: s.count > 0 ? Number((s.sum / s.count).toFixed(2)) : null,
        coveredTickers: s.total,
      }));

      const validMovers = psxEquities.filter(
        (q) => q.dataStatus !== 'UNAVAILABLE' && q.changePercent !== null
      );
      const topGainers = [...validMovers]
        .sort((a, b) => (b.changePercent ?? 0) - (a.changePercent ?? 0))
        .slice(0, 4)
        .map((q) => ({
          symbol: q.symbol,
          name: q.name,
          sector: q.sector,
          price: q.price,
          changePercent: q.changePercent,
          asOf: q.asOf,
        }));
      const topLosers = [...validMovers]
        .sort((a, b) => (a.changePercent ?? 0) - (b.changePercent ?? 0))
        .slice(0, 4)
        .map((q) => ({
          symbol: q.symbol,
          name: q.name,
          sector: q.sector,
          price: q.price,
          changePercent: q.changePercent,
          asOf: q.asOf,
        }));

      if (kse100.dataStatus === 'UNAVAILABLE') {
        ctx.limitations.add(
          `KSE-100 index benchmark (${kse100.symbol}) is currently unavailable from Yahoo Finance and PSX Data Portal in this network environment; individual PSX constituent breadth is reported instead.`
        );
      }

      const latestEqTimestamp =
        validMovers.find((q) => q.asOf)?.asOf || new Date().toISOString();
      registerSource(ctx, {
        title: 'PSX Covered Equities & KSE-100 Market Feed',
        publisher: 'Yahoo Finance / PSX DPS',
        timestamp: kse100.asOf || latestEqTimestamp,
        dataType: 'MARKET',
      });

      const payload = {
        dataMode: 'LIVE',
        marketStatus: getPsxMarketStatus(),
        kse100: {
          symbol: kse100.symbol,
          dataStatus: kse100.dataStatus,
          price: kse100.price,
          changePercent: kse100.changePercent,
          asOf: kse100.asOf,
          source: kse100.source,
          unavailableReason: kse100.unavailableReason,
        },
        breadth: { advancers, decliners, unchanged, unavailable },
        sectorPerformance,
        topGainers,
        topLosers,
      };

      const status =
        validMovers.length === 0 && kse100.dataStatus === 'UNAVAILABLE'
          ? 'UNAVAILABLE'
          : kse100.dataStatus === 'UNAVAILABLE'
            ? 'PARTIAL'
            : 'SUCCESS';

      ctx.traces.push({
        id: `trace_${step}_${toolName}`,
        step,
        toolName,
        whyCalled: `Retrieve PSX KSE-100 status, advance/decline breadth, and sector performance (${parsed.focus})`,
        args: parsed,
        status,
        durationMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
        summary: `KSE-100: ${kse100.price ?? 'UNAVAILABLE'}; PSX breadth: ${advancers} Adv / ${decliners} Dec / ${unchanged} Flat across ${psxEquities.length} tracked equities.`,
        source: 'Yahoo Finance / PSX DPS',
        dataStatus: validMovers.length > 0 ? 'DELAYED' : 'UNAVAILABLE',
        rawOutput: payload,
      });
      return { output: payload };
    }

    if (toolName === 'get_stock_data') {
      const parsed = stockDataArgsSchema.parse(safeArgs);
      if (ctx.demoMode) {
        const quote = DEMO_QUOTES[parsed.symbol];
        if (!quote) {
          const unavailablePayload = {
            dataMode: 'DEMO',
            symbol: parsed.symbol,
            dataStatus: 'UNAVAILABLE',
            source: DEMO_BANNER_LABEL,
            message: `Symbol ${parsed.symbol} is not included in the compact Demo Mode dataset.`,
          };
          ctx.traces.push({
            id: `trace_${step}_${toolName}`,
            step,
            toolName,
            whyCalled: `Fetch quote and candles for ${parsed.symbol} in Demo Mode`,
            args: parsed,
            status: 'UNAVAILABLE',
            durationMs: Date.now() - startedAt,
            timestamp: new Date().toISOString(),
            summary: `${parsed.symbol} not present in Demo Mode sample universe.`,
            source: DEMO_BANNER_LABEL,
            dataStatus: 'DEMO',
            rawOutput: unavailablePayload,
          });
          return { output: unavailablePayload };
        }
        const candles = getDemoCandles(parsed.symbol);
        registerSource(ctx, {
          title: `${quote.symbol} (${quote.name}) Demo Series`,
          publisher: DEMO_BANNER_LABEL,
          timestamp: quote.asOf || new Date().toISOString(),
          dataType: 'DEMO',
        });
        const payload = {
          dataMode: 'DEMO',
          notice: DEMO_BANNER_LABEL,
          quote,
          recentCandles: candles.slice(-10),
          candleCount: candles.length,
        };
        ctx.traces.push({
          id: `trace_${step}_${toolName}`,
          step,
          toolName,
          whyCalled: `Fetch quote and ${parsed.range} historical candles for ${parsed.symbol}`,
          args: parsed,
          status: 'SUCCESS',
          durationMs: Date.now() - startedAt,
          timestamp: new Date().toISOString(),
          summary: `Loaded ${candles.length} demo candles for ${quote.symbol}; sample price ${quote.price} ${quote.currency}.`,
          source: DEMO_BANNER_LABEL,
          dataStatus: 'DEMO',
          rawOutput: payload,
        });
        return { output: payload };
      }

      const [quote, candles] = await Promise.all([
        fetchTickerQuote(parsed.symbol),
        fetchHistoricalCandles(parsed.symbol, parsed.range),
      ]);

      if (quote.dataStatus === 'UNAVAILABLE' && candles.length === 0) {
        ctx.limitations.add(
          `Market price and historical series for ${parsed.symbol} are currently unavailable from Yahoo Finance.`
        );
      } else {
        registerSource(ctx, {
          title: `${quote.symbol} (${quote.name}) Historical & Quote Series`,
          publisher: quote.source,
          timestamp: quote.asOf || new Date().toISOString(),
          dataType: 'MARKET',
        });
      }

      const firstClose = candles[0]?.close ?? null;
      const lastClose = candles[candles.length - 1]?.close ?? null;
      const periodReturnPct =
        firstClose && lastClose && firstClose > 0
          ? Number((((lastClose - firstClose) / firstClose) * 100).toFixed(2))
          : null;

      const payload = {
        dataMode: 'LIVE',
        quote,
        range: parsed.range,
        candleCount: candles.length,
        periodReturnPct,
        recentCandles: candles.slice(-10),
      };

      ctx.traces.push({
        id: `trace_${step}_${toolName}`,
        step,
        toolName,
        whyCalled: `Retrieve quote, technicals, and ${parsed.range} price history for ${parsed.symbol}`,
        args: parsed,
        status: quote.dataStatus === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'SUCCESS',
        durationMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
        summary:
          quote.dataStatus === 'UNAVAILABLE'
            ? `No upstream market data returned for ${parsed.symbol}.`
            : `${quote.symbol}: ${quote.price} ${quote.currency} (${quote.changePercent ?? 0}% 1D), ${candles.length} daily bars loaded.`,
        source: quote.source,
        dataStatus: quote.dataStatus === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'DELAYED',
        rawOutput: payload,
      });
      return { output: payload };
    }

    if (toolName === 'search_financial_news') {
      const parsed = searchNewsArgsSchema.parse(safeArgs);
      let sourceArticles: NewsArticle[];
      let feedStatusText = 'Live RSS';

      if (ctx.demoMode) {
        sourceArticles = DEMO_NEWS_ARTICLES;
        feedStatusText = DEMO_BANNER_LABEL;
      } else {
        const feed = await fetchIntelligenceFeed();
        sourceArticles = feed.articles;
        const okCount = feed.feedStatus.filter((f) => f.status === 'OK').length;
        feedStatusText = `${okCount}/${feed.feedStatus.length} feeds online`;
        if (sourceArticles.length === 0) {
          ctx.limitations.add(
            'Live financial RSS feeds returned zero articles; news evidence is incomplete.'
          );
        }
      }

      const terms = parsed.query
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length >= 2);
      const sectorLower = parsed.sector?.toLowerCase();

      const scored = sourceArticles
        .map((art) => {
          const text = `${art.title} ${art.summary} ${art.categories.join(' ')} ${art.relatedSectors.join(' ')} ${art.relatedTickers.join(' ')}`.toLowerCase();
          let relevance = 0;
          for (const term of terms) {
            if (text.includes(term)) relevance += 2;
          }
          if (sectorLower && text.includes(sectorLower)) {
            relevance += 2.5;
          }
          if (art.categories.includes('PSX') || art.categories.includes('Economy')) {
            relevance += 0.5;
          }
          return { art, relevance };
        })
        .filter((item) => (terms.length === 0 && !sectorLower ? true : item.relevance > 0))
        .sort((a, b) => b.relevance - a.relevance || b.art.impactScore - a.art.impactScore)
        .slice(0, parsed.limit);

      const fallbackTop =
        scored.length > 0
          ? scored.map((s) => s.art)
          : sourceArticles.slice(0, Math.min(parsed.limit, 5));

      const results = fallbackTop.map((art) => {
        registerSource(ctx, {
          title: sanitizeUntrustedText(art.title, 180),
          publisher: art.source,
          url: art.url,
          timestamp: art.publishedAt,
          dataType: ctx.demoMode ? 'DEMO' : 'NEWS',
        });
        return {
          headline: sanitizeUntrustedText(art.title, 220),
          publisher: art.source,
          publishedAt: art.publishedAt,
          url: art.url,
          summary: `<untrusted_external_news>${sanitizeUntrustedText(art.summary, 320)}</untrusted_external_news>`,
          categories: art.categories,
          relatedTickers: art.relatedTickers,
          sentiment: art.sentiment,
          sentimentScore: art.sentimentScore,
        };
      });

      const payload = {
        dataMode: ctx.demoMode ? 'DEMO' : 'LIVE',
        query: parsed.query || 'top_ranked',
        exactQueryMatchCount: scored.length,
        returnedCount: results.length,
        feedHealth: feedStatusText,
        articles: results,
      };

      ctx.traces.push({
        id: `trace_${step}_${toolName}`,
        step,
        toolName,
        whyCalled: `Search financial & geopolitical news for "${parsed.query || 'PSX macro overview'}"`,
        args: parsed,
        status: results.length > 0 ? 'SUCCESS' : 'UNAVAILABLE',
        durationMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
        summary: `Retrieved ${results.length} verified articles (${scored.length} direct keyword matches; ${feedStatusText}).`,
        source: ctx.demoMode ? DEMO_BANNER_LABEL : 'Dawn Business, Business Recorder, Al Jazeera, BBC, WSJ',
        dataStatus: ctx.demoMode ? 'DEMO' : results.length > 0 ? 'LIVE' : 'UNAVAILABLE',
        rawOutput: payload,
      });
      return { output: payload };
    }

    if (toolName === 'get_economic_indicators') {
      const parsed = economicIndicatorsArgsSchema.parse(safeArgs);
      const macro = ctx.demoMode ? DEMO_MACRO_SUMMARY : await fetchMacroIndicators();

      for (const item of macro.items) {
        registerSource(ctx, {
          title: item.label,
          publisher: macro.source,
          timestamp: item.asOf || new Date().toISOString(),
          dataType: ctx.demoMode ? 'DEMO' : 'MACRO',
        });
      }

      const unavailablePakistanSeries: Array<{
        indicator: string;
        status: string;
        reason: string;
      }> = [];

      if (!ctx.demoMode) {
        unavailablePakistanSeries.push(
          {
            indicator: 'SBP Policy Rate (Pakistan)',
            status: 'NOT_CONFIGURED',
            reason:
              'State Bank of Pakistan policy-rate API adapter is not connected; inspect news headlines for recent MPC announcements.',
          },
          {
            indicator: 'SBP Foreign Exchange Reserves',
            status: 'NOT_CONFIGURED',
            reason:
              'Weekly SBP FX reserve feed is not connected; avoid citing unverified reserve figures.',
          },
          {
            indicator: 'Pakistan PBS CPI Inflation',
            status: 'NOT_CONFIGURED',
            reason:
              'Pakistan Bureau of Statistics inflation series is not connected; only FRED US CPI is available if FRED_API_KEY is set.',
          }
        );
        ctx.limitations.add(
          'Live Pakistan-specific official macro series (SBP Policy Rate, SBP FX Reserves, PBS CPI) do not have direct numeric APIs connected; only live USD/PKR (PKR=X), Brent Crude (BZ=F), and optional FRED series are retrieved numerically.'
        );
      }

      const payload = {
        dataMode: ctx.demoMode ? 'DEMO' : 'LIVE',
        requestedIndicators: parsed.indicators,
        source: macro.source,
        note: macro.note,
        availableIndicators: macro.items,
        unavailableSeries: unavailablePakistanSeries,
      };

      ctx.traces.push({
        id: `trace_${step}_${toolName}`,
        step,
        toolName,
        whyCalled: `Retrieve macro indicators (${parsed.indicators.join(', ')})`,
        args: parsed,
        status: macro.items.length > 0 ? 'PARTIAL' : 'UNAVAILABLE',
        durationMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
        summary: `Loaded ${macro.items.length} numeric macro benchmarks (${macro.items.map((i) => `${i.label}: ${i.value}`).join(', ')}); flagged unconfigured SBP/PBS series explicitly.`,
        source: macro.source,
        dataStatus: ctx.demoMode ? 'DEMO' : macro.items.length > 0 ? 'DELAYED' : 'UNAVAILABLE',
        rawOutput: payload,
      });
      return { output: payload };
    }

    if (toolName === 'analyze_sector_impact') {
      const parsed = sectorImpactArgsSchema.parse(safeArgs);
      const driverLower = parsed.driver.toLowerCase();

      const liveQuotes: TickerQuote[] = ctx.demoMode
        ? Object.values(DEMO_QUOTES)
        : await fetchAllUniverseQuotes(6);

      const sectorAnalyses = parsed.sectors.map((sectorName) => {
        const guide = PSX_SECTOR_TRANSMISSION_GUIDE[sectorName];
        const sectorQuotes = liveQuotes.filter(
          (q) => q.sector.toLowerCase() === sectorName.toLowerCase() && !q.isIndex
        );
        const validQuotes = sectorQuotes.filter(
          (q) => q.changePercent !== null && (ctx.demoMode || q.dataStatus !== 'UNAVAILABLE')
        );
        const avgChangePct =
          validQuotes.length > 0
            ? Number(
                (
                  validQuotes.reduce((acc, q) => acc + (q.changePercent ?? 0), 0) /
                  validQuotes.length
                ).toFixed(2)
              )
            : null;

        const mechanisms: string[] = [];
        if (guide) {
          if (/pkr|rupee|fx|currency|depreciat|devaluat|exchange/.test(driverLower)) {
            mechanisms.push(guide.fxDepreciationImpact);
          }
          if (/oil|crude|brent|energy|fuel|petrol/.test(driverLower)) {
            mechanisms.push(guide.oilPriceSurgeImpact);
          }
          if (/rate|sbp|interest|monetary|hike|cut|tighten|easing/.test(driverLower)) {
            if (/cut|lower|eas/.test(driverLower)) mechanisms.push(guide.rateCutImpact);
            else mechanisms.push(guide.rateHikeImpact);
          }
          if (mechanisms.length === 0) {
            mechanisms.push(guide.fxDepreciationImpact, guide.oilPriceSurgeImpact);
          }
        }

        const keyTickers =
          guide?.keyTickers ||
          PSX_EQUITIES.filter((e) => e.sector === sectorName).map((e) => e.symbol);

        return {
          sector: sectorName,
          verifiedObservation: {
            coveredTickers: sectorQuotes.length,
            observedAvg1dChangePct: avgChangePct,
            sampleTickers: validQuotes.slice(0, 3).map((q) => ({
              symbol: q.symbol,
              price: q.price,
              changePercent: q.changePercent,
              asOf: q.asOf,
            })),
            dataType: ctx.demoMode ? 'DEMO' : 'DELAYED_MARKET_DATA',
          },
          analyticalTransmissionMechanisms: mechanisms,
          keyTickers,
          epistemicNote:
            'Transmission mechanisms represent structural economic channels for evaluation, not guaranteed price outcomes.',
        };
      });

      registerSource(ctx, {
        title: `PSX Sector Exposure & Transmission Matrix (${parsed.driver.slice(0, 60)})`,
        publisher: 'Quantiva Sector Analytical Framework',
        timestamp: new Date().toISOString(),
        dataType: 'ANALYSIS',
      });

      const payload = {
        driver: parsed.driver,
        dataMode: ctx.demoMode ? 'DEMO' : 'LIVE',
        sectorCount: sectorAnalyses.length,
        sectorAnalyses,
      };

      ctx.traces.push({
        id: `trace_${step}_${toolName}`,
        step,
        toolName,
        whyCalled: `Evaluate PSX sector exposure & transmission channels for: ${parsed.driver}`,
        args: parsed,
        status: 'SUCCESS',
        durationMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
        summary: `Evaluated ${sectorAnalyses.length} PSX sectors combining observed market moves with structural FX/oil/rate transmission channels.`,
        source: 'Quantiva Sector Analytical Framework + Market Universe',
        dataStatus: ctx.demoMode ? 'DEMO' : 'DELAYED',
        rawOutput: payload,
      });
      return { output: payload };
    }

    if (toolName === 'compare_historical_events') {
      const parsed = historicalCompareArgsSchema.parse(safeArgs);
      const seriesSummaries: Array<Record<string, unknown>> = [];

      for (const symbol of parsed.symbols) {
        const candles = ctx.demoMode
          ? getDemoCandles(symbol)
          : await fetchHistoricalCandles(symbol, parsed.lookback);

        if (candles.length < 10) {
          seriesSummaries.push({
            symbol,
            status: 'UNAVAILABLE',
            note: 'Insufficient historical observations for comparison.',
          });
          continue;
        }

        const startBar = candles[0];
        const endBar = candles[candles.length - 1];
        const periodReturnPct = Number(
          (((endBar.close - startBar.close) / startBar.close) * 100).toFixed(2)
        );

        let peak = candles[0].close;
        let maxDrawdownPct = 0;
        let maxDrawdownDate = candles[0].date;
        let worstDayPct = 0;
        let worstDayDate = candles[0].date;
        let bestDayPct = 0;
        let bestDayDate = candles[0].date;

        for (let i = 1; i < candles.length; i++) {
          const prev = candles[i - 1];
          const curr = candles[i];
          if (curr.close > peak) peak = curr.close;
          const dd = ((curr.close - peak) / peak) * 100;
          if (dd < maxDrawdownPct) {
            maxDrawdownPct = dd;
            maxDrawdownDate = curr.date;
          }
          const dailyPct = ((curr.close - prev.close) / prev.close) * 100;
          if (dailyPct < worstDayPct) {
            worstDayPct = dailyPct;
            worstDayDate = curr.date;
          }
          if (dailyPct > bestDayPct) {
            bestDayPct = dailyPct;
            bestDayDate = curr.date;
          }
        }

        registerSource(ctx, {
          title: `${symbol} ${parsed.lookback} Historical Stress & Drawdown Window`,
          publisher: ctx.demoMode ? DEMO_BANNER_LABEL : 'Yahoo Finance Historical Daily Closes',
          timestamp: endBar.date,
          dataType: ctx.demoMode ? 'DEMO' : 'MARKET',
        });

        seriesSummaries.push({
          symbol,
          status: ctx.demoMode ? 'DEMO' : 'HISTORICAL',
          periodStart: startBar.date,
          periodEnd: endBar.date,
          observations: candles.length,
          periodReturnPct,
          maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
          maxDrawdownDate,
          worstSingleDay: { date: worstDayDate, changePct: Number(worstDayPct.toFixed(2)) },
          bestSingleDay: { date: bestDayDate, changePct: Number(bestDayPct.toFixed(2)) },
        });
      }

      const payload = {
        dataMode: ctx.demoMode ? 'DEMO' : 'HISTORICAL',
        lookback: parsed.lookback,
        comparisons: seriesSummaries,
        limitationNote:
          'Historical co-movements and drawdowns reflect observed sample periods only; correlation across assets does not prove future causation.',
      };

      ctx.traces.push({
        id: `trace_${step}_${toolName}`,
        step,
        toolName,
        whyCalled: `Compare historical volatility and drawdowns across ${parsed.symbols.join(', ')} (${parsed.lookback})`,
        args: parsed,
        status: seriesSummaries.some((s) => s.status !== 'UNAVAILABLE') ? 'SUCCESS' : 'UNAVAILABLE',
        durationMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
        summary: `Computed empirical drawdown and return benchmarks over ${parsed.lookback} for ${parsed.symbols.join(', ')}.`,
        source: ctx.demoMode ? DEMO_BANNER_LABEL : 'Yahoo Finance Historical Series',
        dataStatus: ctx.demoMode ? 'DEMO' : 'HISTORICAL',
        rawOutput: payload,
      });
      return { output: payload };
    }

    if (toolName === 'generate_intelligence_report') {
      const parsed = generateReportArgsSchema.parse(safeArgs);
      ctx.traces.push({
        id: `trace_${step}_${toolName}`,
        step,
        toolName,
        whyCalled: 'Synthesize verified evidence, sector exposures, risks, and citations into final structured report',
        args: { sectionCount: 8, sectorCount: parsed.potentiallyAffectedSectors.length },
        status: 'SUCCESS',
        durationMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
        summary: `Compiled structured report covering ${parsed.potentiallyAffectedSectors.length} sectors, ${parsed.relevantNewsAndEvents.length} events, and ${parsed.risksAndUncertainties.length} uncertainty factors.`,
        source: 'Quantiva Agent Synthesizer',
        dataStatus: ctx.demoMode ? 'DEMO' : 'LIVE',
        rawOutput: { compiled: true },
      });

      return {
        output: { compiled: true },
        structuredReportDraft: {
          executiveSummary: parsed.executiveSummary,
          whatAgentInvestigated: parsed.whatAgentInvestigated,
          marketAndEconomicContext: parsed.marketAndEconomicContext,
          relevantNewsAndEvents: parsed.relevantNewsAndEvents,
          potentiallyAffectedSectors: parsed.potentiallyAffectedSectors,
          bullishConsiderations: parsed.bullishConsiderations,
          bearishConsiderations: parsed.bearishConsiderations,
          risksAndUncertainties: parsed.risksAndUncertainties,
        },
      };
    }

    throw new Error(`Unknown agent tool requested: ${toolName}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Tool execution failed.';
    logEvent('ERROR', 'agent-tools', `Tool ${toolName} failed`, {
      step,
      toolName,
      error: message,
    });
    ctx.traces.push({
      id: `trace_${step}_${toolName}`,
      step,
      toolName,
      whyCalled: `Execute ${toolName}`,
      args: safeArgs,
      status: 'ERROR',
      durationMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
      summary: `Tool failed: ${message}`,
      source: 'Agent Runtime',
      dataStatus: 'UNAVAILABLE',
      rawOutput: { error: message },
    });
    ctx.limitations.add(`Tool "${toolName}" encountered an execution error: ${message}`);
    return { output: { error: message, status: 'ERROR' } };
  }
}

export function getKnownSymbolListHint(): string {
  return ALL_UNIVERSE_TICKERS.map((t) => `${t.symbol} (${t.name})`).join(', ');
}
