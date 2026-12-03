import { GoogleGenAI } from '@google/genai';
import { serverConfig } from '../config/env.ts';
import type { NewsArticle, TickerQuote, AlphaSignal } from '../../src/types/quantiva.ts';

interface PortfolioContext {
  name: string;
  currency: 'PKR' | 'USD';
  cashBalance: number;
  positions: Array<{ symbol: string; quantity: number; avgCost: number }>;
}

export async function generateFinancialAssistantReply(params: {
  userId: string;
  message: string;
  focusedQuote?: TickerQuote | null;
  focusedSignal?: AlphaSignal | null;
  kse100Quote?: TickerQuote | null;
  topNews: NewsArticle[];
  portfolioSummary?: PortfolioContext;
}): Promise<{ reply: string; model: string }> {
  if (!serverConfig.geminiApiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const ai = new GoogleGenAI({
    apiKey: serverConfig.geminiApiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const contextLines: string[] = [
    `Authenticated Analyst ID: ${params.userId}`,
    `Current UTC Time: ${new Date().toISOString()}`,
  ];

  if (params.kse100Quote) {
    contextLines.push(
      `KSE-100 Index (^KSE): status=${params.kse100Quote.dataStatus}, price=${
        params.kse100Quote.price ?? 'UNAVAILABLE'
      }, change=${params.kse100Quote.changePercent ?? 'N/A'}%, asOf=${
        params.kse100Quote.asOf ?? 'N/A'
      }`
    );
  }

  if (params.focusedQuote) {
    contextLines.push(
      `Focused Ticker (${params.focusedQuote.symbol} - ${params.focusedQuote.name}): status=${
        params.focusedQuote.dataStatus
      }, price=${params.focusedQuote.price ?? 'UNAVAILABLE'} ${params.focusedQuote.currency}, change=${
        params.focusedQuote.changePercent ?? 'N/A'
      }%, RSI-14=${params.focusedQuote.rsi14 ?? 'N/A'}, 20D Volatility=${
        params.focusedQuote.volatility20d ?? 'N/A'
      }%`
    );
  }

  if (params.focusedSignal) {
    contextLines.push(
      `Quantiva Signal (${params.focusedSignal.symbol}): direction=${params.focusedSignal.direction}, alphaScore=${params.focusedSignal.alphaScore}, confidence=${params.focusedSignal.confidence}, regime=${params.focusedSignal.regime}, sentiment=${params.focusedSignal.sentiment} (${params.focusedSignal.sentimentScore}), crisisMode=${params.focusedSignal.crisisMode}, engine=${params.focusedSignal.engineSource}, factors=[${params.focusedSignal.contributingFactors.join('; ')}]`
    );
  }

  if (params.portfolioSummary) {
    const posText =
      params.portfolioSummary.positions.length > 0
        ? params.portfolioSummary.positions
            .map((p) => `${p.symbol}: ${p.quantity} shares @ avg ${p.avgCost}`)
            .join(', ')
        : 'No open positions';
    contextLines.push(
      `User Authorized Paper Portfolio ("${params.portfolioSummary.name}"): currency=${params.portfolioSummary.currency}, cashBalance=${params.portfolioSummary.cashBalance}, positions=[${posText}]`
    );
  } else {
    contextLines.push('User Paper Portfolio: None attached to this query.');
  }

  if (params.topNews.length > 0) {
    contextLines.push('Recent Verified RSS Headlines:');
    for (const art of params.topNews.slice(0, 8)) {
      contextLines.push(
        `- [${art.source} | ${art.publishedAt.slice(0, 16)} | ${art.sentiment} (${art.sentimentScore})] ${art.title}`
      );
    }
  } else {
    contextLines.push('Recent RSS Headlines: Unavailable at this moment.');
  }

  const systemInstruction = [
    'You are the Quantiva Financial Intelligence Assistant for serious institutional and retail equity analysts focused on the Pakistan Stock Exchange (PSX) and global macro markets.',
    'STRICT EPISTEMIC RULES:',
    '1. Ground every factual claim strictly in the provided context block. Never invent prices, percentages, earnings numbers, or news headlines.',
    '2. Clearly distinguish verified market observations (with data delay notice) from Quantiva quantitative model estimates.',
    '3. Explain uncertainty, risks, and regime sensitivity. Never guarantee investment returns or present speculative projections as certainty.',
    '4. If a requested ticker price, macro series, or neural BiLSTM output is unavailable in the context, state that explicitly.',
    '5. Keep answers concise, structured, and analytical.',
  ].join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `MARKET & PORTFOLIO CONTEXT:\n${contextLines.join('\n')}\n\nUSER QUESTION:\n${params.message}`,
    config: {
      systemInstruction,
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error('The AI model returned an empty response.');
  }

  return {
    reply: text,
    model: 'gemini-4-hydrogen',
  };
}
