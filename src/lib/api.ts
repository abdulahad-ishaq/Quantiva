import type {
  AlphaSignal,
  BacktestResult,
  BacktestStrategyConfig,
  CandlePoint,
  InvestigationResult,
  MarketOverviewPayload,
  NewsArticle,
  TickerQuote,
} from '../types/quantiva.ts';
import type { MacroSummary } from '../../server/services/macroService.ts';
import type { FeedHealth } from '../../server/services/newsService.ts';

async function handleApiResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody?.error) message = errBody.error;
    } catch {
      // Ignore parse failure
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export async function fetchMarketOverview(): Promise<MarketOverviewPayload> {
  const res = await fetch('/api/market/overview');
  return handleApiResponse<MarketOverviewPayload>(res);
}

export interface TickerDetailResponse {
  quote: TickerQuote;
  candles: CandlePoint[];
  signal: AlphaSignal;
  relatedNews: NewsArticle[];
  macroIndicators: MacroSummary;
}

export async function fetchTickerDetail(
  symbol: string,
  range: '1mo' | '3mo' | '6mo' | '1y' | '2y' = '3mo'
): Promise<TickerDetailResponse> {
  const res = await fetch(
    `/api/market/ticker/${encodeURIComponent(symbol)}?range=${encodeURIComponent(range)}`
  );
  return handleApiResponse<TickerDetailResponse>(res);
}

export interface NewsFeedResponse {
  articles: NewsArticle[];
  total: number;
  page: number;
  totalPages: number;
  feedStatus: FeedHealth[];
  fetchedAt: string;
}

export async function fetchNewsFeed(params: {
  category?: string;
  search?: string;
  sort?: 'impact' | 'newest';
  page?: number;
  limit?: number;
}): Promise<NewsFeedResponse> {
  const qs = new URLSearchParams();
  if (params.category && params.category !== 'All') qs.set('category', params.category);
  if (params.search) qs.set('search', params.search);
  if (params.sort) qs.set('sort', params.sort);
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  const res = await fetch(`/api/market/news?${qs.toString()}`);
  return handleApiResponse<NewsFeedResponse>(res);
}

export async function runBacktestApi(
  token: string,
  config: BacktestStrategyConfig
): Promise<BacktestResult> {
  const res = await fetch('/api/backtest/run', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(config),
  });
  return handleApiResponse<BacktestResult>(res);
}

export interface ValidatedPaperOrder {
  valid: boolean;
  execution: {
    symbol: string;
    exchange: 'PSX' | 'GLOBAL';
    side: 'BUY' | 'SELL';
    quantity: number;
    unitPrice: number;
    fee: number;
    totalAmount: number;
    currency: 'PKR' | 'USD';
    asOf: string | null;
    dataStatus: string;
  };
}

export async function validatePaperOrderApi(
  token: string,
  payload: {
    portfolioId: string;
    symbol: string;
    side: 'BUY' | 'SELL';
    quantity: number;
    portfolioCurrency: 'PKR' | 'USD';
    currentCashBalance: number;
    currentPositionQty: number;
  }
): Promise<ValidatedPaperOrder> {
  const res = await fetch('/api/paper/validate-order', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return handleApiResponse<ValidatedPaperOrder>(res);
}

export async function sendAssistantMessageApi(
  token: string,
  payload: {
    message: string;
    focusedSymbol?: string;
    portfolioSummary?: {
      name: string;
      currency: 'PKR' | 'USD';
      cashBalance: number;
      positions: Array<{ symbol: string; quantity: number; avgCost: number }>;
    };
  }
): Promise<{ reply: string; model: string }> {
  const res = await fetch('/api/assistant/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return handleApiResponse<{ reply: string; model: string }>(res);
}

export async function runAgentInvestigationApi(
  payload: {
    question: string;
    focusedSymbol?: string;
    demoMode?: boolean;
  },
  token?: string | null
): Promise<InvestigationResult> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch('/api/agent/investigate', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleApiResponse<InvestigationResult>(res);
}

export async function fetchAgentToolsApi(): Promise<{
  orchestrator: string;
  tools: Array<{ name: string; description: string; parameters?: unknown }>;
}> {
  const res = await fetch('/api/agent/tools');
  return handleApiResponse(res);
}
