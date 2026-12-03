import { z } from 'zod';
import type { SubscriptionTier, TierEntitlements } from '../types/quantiva.ts';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const VALIDATION_LIMITS = {
  ID_REGEX: /^[a-zA-Z0-9_-]{1,128}$/,
  SYMBOL_REGEX: /^[A-Z0-9.=^-]{1,16}$/,
  NAME_MAX: 60,
  DESCRIPTION_MAX: 200,
  COMPANY_NAME_MAX: 120,
  NOTES_MAX: 300,
  REPORT_TITLE_MAX: 120,
  REPORT_SUMMARY_MAX: 4000,
  CHAT_MESSAGE_MAX: 1200,
} as const;

export const tickerSymbolSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(VALIDATION_LIMITS.SYMBOL_REGEX, 'Invalid ticker symbol format');

export const watchlistCreateSchema = z.object({
  name: z.string().trim().min(1, 'Watchlist name is required').max(VALIDATION_LIMITS.NAME_MAX),
  description: z.string().trim().max(VALIDATION_LIMITS.DESCRIPTION_MAX).default(''),
});

export const watchlistItemCreateSchema = z.object({
  symbol: tickerSymbolSchema,
  exchange: z.enum(['PSX', 'GLOBAL']),
  companyName: z.string().trim().min(1).max(VALIDATION_LIMITS.COMPANY_NAME_MAX),
  notes: z.string().trim().max(VALIDATION_LIMITS.NOTES_MAX).default(''),
});

export const alertCreateSchema = z.object({
  symbol: tickerSymbolSchema,
  conditionType: z.enum(['PRICE_ABOVE', 'PRICE_BELOW', 'ALPHA_LONG', 'ALPHA_SHORT', 'CRISIS_MODE']),
  threshold: z.number().finite().min(-10000000).max(100000000),
  channel: z.enum(['IN_APP', 'EMAIL']),
});

export const paperPortfolioCreateSchema = z.object({
  name: z.string().trim().min(1, 'Portfolio name is required').max(VALIDATION_LIMITS.NAME_MAX),
  currency: z.enum(['PKR', 'USD']),
  initialCapital: z.number().finite().positive().max(1000000000),
});

export const paperOrderRequestSchema = z.object({
  portfolioId: z.string().trim().regex(VALIDATION_LIMITS.ID_REGEX),
  symbol: tickerSymbolSchema,
  side: z.enum(['BUY', 'SELL']),
  quantity: z.number().finite().positive().max(100000000),
  portfolioCurrency: z.enum(['PKR', 'USD']),
  currentCashBalance: z.number().finite().nonnegative(),
  currentPositionQty: z.number().finite().nonnegative(),
});

export const backtestRequestSchema = z
  .object({
    symbol: tickerSymbolSchema,
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid start date (YYYY-MM-DD)'),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid end date (YYYY-MM-DD)'),
    strategy: z.enum(['SMA_CROSSOVER', 'RSI_MEAN_REVERSION', 'VOLATILITY_REGIME', 'QUANTIVA_BILSTM']),
    initialCapital: z.number().finite().min(1000).max(1000000000),
    transactionCostBps: z.number().finite().min(0).max(500),
    positionSizePct: z.number().finite().min(5).max(100),
  })
  .refine((val) => val.startDate < val.endDate, {
    message: 'Start date must precede end date',
    path: ['endDate'],
  });

export const assistantChatRequestSchema = z.object({
  message: z.string().trim().min(1).max(VALIDATION_LIMITS.CHAT_MESSAGE_MAX),
  focusedSymbol: tickerSymbolSchema.optional(),
  portfolioSummary: z
    .object({
      name: z.string().max(60),
      currency: z.enum(['PKR', 'USD']),
      cashBalance: z.number().finite().nonnegative(),
      positions: z
        .array(
          z.object({
            symbol: tickerSymbolSchema,
            quantity: z.number().finite().nonnegative(),
            avgCost: z.number().finite().nonnegative(),
          })
        )
        .max(50),
    })
    .optional(),
});

export const TIER_ENTITLEMENTS: Record<SubscriptionTier, TierEntitlements> = {
  free: {
    tier: 'free',
    label: 'Free',
    priceMonthlyUsd: 0,
    maxWatchlistTickers: 1,
    historyDaysLimit: 30,
    allowMultiTickerCompare: false,
    allowPaperTrading: false,
    allowEmailAlerts: false,
    allowCsvExport: false,
    allowBasicPdfReports: false,
    allowGlobalMarkets: false,
    allowAdvancedBacktesting: false,
    allowAiAssistant: false,
    allowCrisisAlerts: false,
    allowWalkForwardValidation: false,
  },
  plus: {
    tier: 'plus',
    label: 'Plus',
    priceMonthlyUsd: 5,
    maxWatchlistTickers: 5,
    historyDaysLimit: 90,
    allowMultiTickerCompare: true,
    allowPaperTrading: true,
    allowEmailAlerts: true,
    allowCsvExport: true,
    allowBasicPdfReports: true,
    allowGlobalMarkets: false,
    allowAdvancedBacktesting: false,
    allowAiAssistant: false,
    allowCrisisAlerts: false,
    allowWalkForwardValidation: false,
  },
  premium: {
    tier: 'premium',
    label: 'Premium',
    priceMonthlyUsd: 17,
    maxWatchlistTickers: 1000,
    historyDaysLimit: 365,
    allowMultiTickerCompare: true,
    allowPaperTrading: true,
    allowEmailAlerts: true,
    allowCsvExport: true,
    allowBasicPdfReports: true,
    allowGlobalMarkets: true,
    allowAdvancedBacktesting: true,
    allowAiAssistant: true,
    allowCrisisAlerts: true,
    allowWalkForwardValidation: true,
  },
};

export const agentInvestigateRequestSchema = z.object({
  question: z
    .string()
    .trim()
    .min(6, 'Please enter a specific financial question (at least 6 characters).')
    .max(VALIDATION_LIMITS.CHAT_MESSAGE_MAX),
  focusedSymbol: tickerSymbolSchema.optional(),
  demoMode: z.boolean().default(false),
});

export const investigationSaveSchema = z.object({
  question: z.string().trim().min(1).max(VALIDATION_LIMITS.CHAT_MESSAGE_MAX),
  executiveSummary: z.string().trim().min(1).max(2000),
  dataMode: z.enum(['LIVE', 'DEMO', 'MIXED']),
  toolsUsedCount: z.number().int().min(0).max(50),
  sourceCount: z.number().int().min(0).max(100),
  reportJson: z.string().min(2).max(28000),
});

export function sanitizeText(input: string): string {
  return input.replace(/[<>]/g, '').trim();
}
