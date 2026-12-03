export type ExchangeType = 'PSX' | 'GLOBAL';
export type CurrencyCode = 'PKR' | 'USD';
export type SignalDirection = 'LONG' | 'SHORT' | 'FLAT';
export type MarketRegime = 'Bull' | 'Bear' | 'Neutral';
export type SentimentLabel = 'Positive' | 'Negative' | 'Neutral';
export type SubscriptionTier = 'free' | 'plus' | 'premium';
export type MarketDataStatus = 'DELAYED' | 'LIVE' | 'UNAVAILABLE';

export interface TickerMetadata {
  symbol: string;
  yahooSymbol: string;
  name: string;
  exchange: ExchangeType;
  sector: string;
  currency: CurrencyCode;
  shariahCompliant: boolean | null;
  cpecRelated: boolean;
  isIndex?: boolean;
}

export interface CandlePoint {
  date: string;
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  sma20?: number | null;
  sma50?: number | null;
  rsi14?: number | null;
  sentimentScore?: number | null;
}

export interface TickerQuote {
  symbol: string;
  name: string;
  exchange: ExchangeType;
  sector: string;
  currency: CurrencyCode;
  shariahCompliant: boolean | null;
  cpecRelated: boolean;
  isIndex?: boolean;
  dataStatus: MarketDataStatus;
  source: string;
  delayNotice: string;
  asOf: string | null;
  price: number | null;
  previousClose: number | null;
  change: number | null;
  changePercent: number | null;
  volume: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  rsi14: number | null;
  volatility20d: number | null;
  unavailableReason?: string;
}

export interface AlphaSignal {
  symbol: string;
  direction: SignalDirection;
  alphaScore: number; // -1 to +1
  confidence: number; // 0 to 1
  regime: MarketRegime;
  sentiment: SentimentLabel;
  sentimentScore: number; // -1 to +1
  crisisMode: boolean;
  engineSource: 'QUANTIVA_QUANT_BASELINE' | 'QUANTIVA_BILSTM_REMOTE' | 'UNAVAILABLE';
  generatedAt: string;
  contributingFactors: string[];
  modelNote: string;
}

export interface TickerWithSignal {
  quote: TickerQuote;
  signal: AlphaSignal;
}

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  url: string;
  source: string;
  publishedAt: string;
  categories: string[];
  relatedTickers: string[];
  relatedSectors: string[];
  sentiment: SentimentLabel;
  sentimentScore: number;
  impactScore: number;
  estimatedImpact: 'High' | 'Medium' | 'Low';
  matchedKeywords: string[];
}

export interface MarketOverviewPayload {
  marketStatus: {
    exchange: 'PSX';
    isOpen: boolean;
    statusLabel: string;
    scheduleNote: string;
    karachiTime: string;
  };
  kse100: TickerQuote | null;
  breadth: {
    advancers: number;
    decliners: number;
    unchanged: number;
    unavailable: number;
  };
  sectorPerformance: {
    sector: string;
    avgChangePercent: number | null;
    tickerCount: number;
  }[];
  topGainers: TickerWithSignal[];
  topLosers: TickerWithSignal[];
  universe: TickerWithSignal[];
  dominantRegime: MarketRegime;
  marketSentiment: {
    label: SentimentLabel;
    score: number;
    crisisMode: boolean;
    articleCount: number;
  };
  macroIndicators: {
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
  };
  modelStatus: {
    bilstmConnected: boolean;
    activeEngine: string;
    note: string;
  };
  fetchedAt: string;
}

export interface BacktestStrategyConfig {
  symbol: string;
  startDate: string;
  endDate: string;
  strategy: 'SMA_CROSSOVER' | 'RSI_MEAN_REVERSION' | 'VOLATILITY_REGIME' | 'QUANTIVA_BILSTM';
  initialCapital: number;
  transactionCostBps: number;
  positionSizePct: number;
}

export interface BacktestEquityPoint {
  date: string;
  strategyEquity: number;
  benchmarkEquity: number;
  drawdownPct: number;
  position: number;
}

export interface BacktestResult {
  available: boolean;
  unavailableReason?: string;
  symbol: string;
  strategy: BacktestStrategyConfig['strategy'];
  currency: CurrencyCode;
  periodStart: string;
  periodEnd: string;
  tradingDays: number;
  metrics: {
    totalReturnPct: number;
    benchmarkReturnPct: number;
    sharpeRatio: number;
    maxDrawdownPct: number;
    winRatePct: number;
    tradeCount: number;
    rmse: number | null;
  };
  equityCurve: BacktestEquityPoint[];
  validationNote: string;
}

export interface TierEntitlements {
  tier: SubscriptionTier;
  label: string;
  priceMonthlyUsd: number;
  maxWatchlistTickers: number;
  historyDaysLimit: number;
  allowMultiTickerCompare: boolean;
  allowPaperTrading: boolean;
  allowEmailAlerts: boolean;
  allowCsvExport: boolean;
  allowBasicPdfReports: boolean;
  allowGlobalMarkets: boolean;
  allowAdvancedBacktesting: boolean;
  allowAiAssistant: boolean;
  allowCrisisAlerts: boolean;
  allowWalkForwardValidation: boolean;
}

export interface UserProfileDoc {
  uid: string;
  email: string;
  displayName: string;
  tier: SubscriptionTier;
  role: 'analyst';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface UserPreferencesDoc {
  userId: string;
  defaultCurrency: CurrencyCode;
  defaultExchange: ExchangeType;
  emailAlertsEnabled: boolean;
  crisisAlertsEnabled: boolean;
  updatedAt: unknown;
}

export interface WatchlistDoc {
  id: string;
  userId: string;
  name: string;
  description: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface WatchlistItemDoc {
  id: string;
  userId: string;
  watchlistId: string;
  symbol: string;
  exchange: ExchangeType;
  companyName: string;
  notes: string;
  createdAt: unknown;
}

export interface AlertDoc {
  id: string;
  userId: string;
  symbol: string;
  conditionType: 'PRICE_ABOVE' | 'PRICE_BELOW' | 'ALPHA_LONG' | 'ALPHA_SHORT' | 'CRISIS_MODE';
  threshold: number;
  channel: 'IN_APP' | 'EMAIL';
  status: 'ACTIVE' | 'TRIGGERED' | 'ARCHIVED';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface PaperPortfolioDoc {
  id: string;
  userId: string;
  name: string;
  currency: CurrencyCode;
  initialCapital: number;
  cashBalance: number;
  status: 'ACTIVE' | 'CLOSED';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface PaperPositionDoc {
  userId: string;
  portfolioId: string;
  symbol: string;
  exchange: ExchangeType;
  quantity: number;
  avgCost: number;
  updatedAt: unknown;
}

export interface PaperTransactionDoc {
  id: string;
  userId: string;
  portfolioId: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  price: number;
  fee: number;
  totalAmount: number;
  currency: CurrencyCode;
  createdAt: unknown;
}

export interface GeneratedReportDoc {
  id: string;
  userId: string;
  title: string;
  reportType: 'MARKET_BRIEF' | 'TICKER_DOSSIER' | 'PORTFOLIO_AUDIT';
  symbol: string;
  summary: string;
  format: 'MARKDOWN' | 'CSV' | 'PDF_PRINT';
  createdAt: unknown;
}

export type AgentDataMode = 'LIVE' | 'DEMO' | 'MIXED';

export interface ToolExecutionTrace {
  id: string;
  step: number;
  toolName: string;
  whyCalled: string;
  args: Record<string, unknown>;
  status: 'SUCCESS' | 'PARTIAL' | 'UNAVAILABLE' | 'ERROR';
  durationMs: number;
  timestamp: string;
  summary: string;
  source: string;
  dataStatus: 'LIVE' | 'DELAYED' | 'HISTORICAL' | 'DEMO' | 'UNAVAILABLE';
  rawOutput: unknown;
}

export interface AgentSourceReference {
  title: string;
  publisher: string;
  url?: string;
  timestamp: string;
  dataType: 'MARKET' | 'MACRO' | 'NEWS' | 'ANALYSIS' | 'DEMO';
}

export interface SectorImpactItem {
  sector: string;
  exposureDirection: 'Positive' | 'Negative' | 'Mixed' | 'Monitor';
  verifiedContext: string;
  analyticalMechanism: string;
  keyTickers: string[];
}

export interface StructuredInvestigationReport {
  executiveSummary: string;
  whatAgentInvestigated: string[];
  marketAndEconomicContext: string;
  relevantNewsAndEvents: Array<{
    headline: string;
    publisher: string;
    publishedAt: string;
    url?: string;
    takeaway: string;
  }>;
  potentiallyAffectedSectors: SectorImpactItem[];
  bullishConsiderations: string[];
  bearishConsiderations: string[];
  risksAndUncertainties: string[];
  sourcesAndTimestamps: AgentSourceReference[];
  disclaimer: string;
}

export interface InvestigationResult {
  investigationId: string;
  question: string;
  dataMode: AgentDataMode;
  model: string;
  orchestrator: string;
  createdAt: string;
  durationMs: number;
  toolActivity: ToolExecutionTrace[];
  report: StructuredInvestigationReport;
  limitations: string[];
  errors: string[];
}

export interface InvestigationDoc {
  id: string;
  userId: string;
  question: string;
  executiveSummary: string;
  dataMode: AgentDataMode;
  toolsUsedCount: number;
  sourceCount: number;
  reportJson: string;
  createdAt: unknown;
}
