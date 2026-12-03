import { Router } from 'express';
import {
  agentInvestigateRequestSchema,
  assistantChatRequestSchema,
  backtestRequestSchema,
  paperOrderRequestSchema,
} from '../../src/lib/validation.ts';
import { optionalAuth, requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { AGENT_TOOL_DESCRIPTIONS } from '../services/agentTools.ts';
import { generateFinancialAssistantReply } from '../services/geminiAssistantService.ts';
import { activeIntelligenceAgent } from '../services/intelligenceAgentService.ts';
import { logEvent } from '../services/logger.ts';
import { fetchHistoricalCandles, fetchTickerQuote } from '../services/marketDataService.ts';
import { fetchIntelligenceFeed } from '../services/newsService.ts';
import { generateTickerSignal, runChronologicalBacktest } from '../services/quantivaEngine.ts';
import { handleNewsQuery } from './marketRoutes.ts';

export const quantRouter = Router();

quantRouter.get('/news', async (req, res, next) => {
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

quantRouter.get('/agent/tools', (_req, res) => {
  res.json({
    orchestrator: activeIntelligenceAgent.name,
    tools: AGENT_TOOL_DESCRIPTIONS,
  });
});

quantRouter.post(
  '/agent/investigate',
  optionalAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = agentInvestigateRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error:
            parsed.error.issues[0]?.message ||
            'Invalid investigation request. Provide a clear financial question.',
        });
        return;
      }

      const { question, focusedSymbol, demoMode } = parsed.data;
      const result = await activeIntelligenceAgent.investigate({
        question,
        focusedSymbol,
        demoMode,
        userId: req.user?.uid || null,
      });

      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Agent investigation failed.';
      logEvent('ERROR', 'agent-route', 'Agent investigation endpoint failed', { error: msg });
      if (msg.includes('GEMINI_API_KEY')) {
        res.status(503).json({
          error: 'Gemini AI Agent is not configured on this server (missing GEMINI_API_KEY).',
        });
        return;
      }
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('quota')) {
        res.status(429).json({
          error:
            'Gemini API rate or quota limit reached. Please wait briefly and retry, or check GEMINI_API_KEY quota.',
        });
        return;
      }
      const safeMsg = msg
        .replace(/key=[^&\s"']+/gi, 'key=[REDACTED]')
        .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
        .slice(0, 260);
      res.status(502).json({
        error: `AI Agent upstream error: ${safeMsg}`,
      });
    }
  }
);

quantRouter.post('/backtest/run', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = backtestRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid backtest configuration.',
      });
      return;
    }

    const config = parsed.data;
    const [quote, candles] = await Promise.all([
      fetchTickerQuote(config.symbol),
      fetchHistoricalCandles(config.symbol, '2y'),
    ]);

    const result = runChronologicalBacktest(config, candles, quote.currency);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

quantRouter.post(
  '/paper/validate-order',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = paperOrderRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid paper trade order.',
        });
        return;
      }

      const order = parsed.data;
      const quote = await fetchTickerQuote(order.symbol);

      if (quote.dataStatus === 'UNAVAILABLE' || quote.price === null || quote.price <= 0) {
        res.status(422).json({
          error: `Live/delayed market price is unavailable for ${order.symbol}. Paper orders cannot be executed without verified price data.`,
        });
        return;
      }

      if (quote.currency !== order.portfolioCurrency) {
        res.status(400).json({
          error: `Currency mismatch: ${order.symbol} trades in ${quote.currency}, while the selected paper portfolio uses ${order.portfolioCurrency}.`,
        });
        return;
      }

      const unitPrice = quote.price;
      const grossNotional = Number((unitPrice * order.quantity).toFixed(4));
      const fee = Number((grossNotional * 0.0015).toFixed(4)); // 15 bps simulated brokerage/CDC fee

      if (order.side === 'BUY') {
        const totalCost = Number((grossNotional + fee).toFixed(4));
        if (totalCost > order.currentCashBalance) {
          res.status(400).json({
            error: `Insufficient virtual cash balance. Required ${totalCost.toFixed(
              2
            )} ${quote.currency}, available ${order.currentCashBalance.toFixed(2)} ${quote.currency}.`,
          });
          return;
        }
        res.json({
          valid: true,
          execution: {
            symbol: quote.symbol,
            exchange: quote.exchange,
            side: 'BUY',
            quantity: order.quantity,
            unitPrice,
            fee,
            totalAmount: totalCost,
            currency: quote.currency,
            asOf: quote.asOf,
            dataStatus: quote.dataStatus,
          },
        });
        return;
      }

      if (order.quantity > order.currentPositionQty) {
        res.status(400).json({
          error: `Insufficient open position to sell. Requested ${order.quantity} shares, holding ${order.currentPositionQty}.`,
        });
        return;
      }

      const netProceeds = Number(Math.max(0.01, grossNotional - fee).toFixed(4));
      res.json({
        valid: true,
        execution: {
          symbol: quote.symbol,
          exchange: quote.exchange,
          side: 'SELL',
          quantity: order.quantity,
          unitPrice,
          fee,
          totalAmount: netProceeds,
          currency: quote.currency,
          asOf: quote.asOf,
          dataStatus: quote.dataStatus,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

quantRouter.post('/assistant/chat', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = assistantChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid assistant message.',
      });
      return;
    }

    const { message, focusedSymbol, portfolioSummary } = parsed.data;
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Authenticated user identity required.' });
      return;
    }

    const [kse100Quote, feedData, focusedQuote, focusedCandles] = await Promise.all([
      fetchTickerQuote('^KSE'),
      fetchIntelligenceFeed(),
      focusedSymbol ? fetchTickerQuote(focusedSymbol) : Promise.resolve(null),
      focusedSymbol ? fetchHistoricalCandles(focusedSymbol, '3mo') : Promise.resolve([]),
    ]);

    const focusedSignal =
      focusedQuote && focusedCandles.length > 0
        ? generateTickerSignal(focusedQuote, focusedCandles, feedData.articles)
        : null;

    const result = await generateFinancialAssistantReply({
      userId: uid,
      message,
      focusedQuote,
      focusedSignal,
      kse100Quote,
      topNews: feedData.articles,
      portfolioSummary,
    });

    res.json(result);
  } catch (err) {
    if (err instanceof Error && err.message.includes('GEMINI_API_KEY')) {
      res.status(503).json({
        error: 'Gemini AI Assistant is not configured on this server.',
      });
      return;
    }
    next(err);
  }
});
