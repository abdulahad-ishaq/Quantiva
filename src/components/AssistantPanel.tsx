import React, { useState } from 'react';
import { Send, X } from 'lucide-react';
import { sendAssistantMessageApi } from '../lib/api.ts';
import type { PaperPortfolioDoc, PaperPositionDoc, TierEntitlements } from '../types/quantiva.ts';
import { ErrorBanner } from './ui/Primitives.tsx';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  model?: string;
}

interface AssistantPanelProps {
  open: boolean;
  onClose: () => void;
  isAuthenticated: boolean;
  onSignIn: () => void;
  getIdToken: () => Promise<string | null>;
  entitlements: TierEntitlements;
  focusedSymbol: string | null;
  activePortfolio: PaperPortfolioDoc | null;
  positions: PaperPositionDoc[];
}

export function AssistantPanel({
  open,
  onClose,
  isAuthenticated,
  onSignIn,
  getIdToken,
  entitlements,
  focusedSymbol,
  activePortfolio,
  positions,
}: AssistantPanelProps) {
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || loading) return;

    setError(null);
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication required.');

      const res = await sendAssistantMessageApi(token, {
        message: trimmed,
        focusedSymbol: focusedSymbol || undefined,
        portfolioSummary: activePortfolio
          ? {
              name: activePortfolio.name,
              currency: activePortfolio.currency,
              cashBalance: activePortfolio.cashBalance,
              positions: positions.map((p) => ({
                symbol: p.symbol,
                quantity: p.quantity,
                avgCost: p.avgCost,
              })),
            }
          : undefined,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          model: res.model,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assistant request failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <aside
      aria-label="Quantiva Financial Intelligence Assistant"
      className="fixed inset-y-0 right-0 z-40 w-full sm:w-[420px] bg-white border-l border-slate-200 flex flex-col shadow-xl"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">AI Financial Assistant</h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Grounded in live market quotes, RSS sentiment{activePortfolio ? ', & your paper portfolio' : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close assistant"
          className="p-1.5 text-slate-500 hover:text-slate-900 rounded"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {!entitlements.allowAiAssistant && (
        <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
          {entitlements.label} Tier Notice: AI Assistant belongs to Premium ($17/mo) in production. Authenticated evaluation is enabled below.
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {!isAuthenticated ? (
          <div className="p-4 border border-slate-200 rounded-md bg-slate-50 text-xs text-slate-600 space-y-3">
            <p>
              Sign in to query the Quantiva AI Financial Assistant with verified market context and your private paper portfolio.
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="px-3 py-1.5 font-medium text-white bg-blue-700 rounded hover:bg-blue-800"
            >
              Sign In with Google
            </button>
          </div>
        ) : (
          <>
            {messages.length === 0 && (
              <div className="text-xs text-slate-600 space-y-2.5 bg-slate-50 border border-slate-200 rounded-md p-3.5">
                <p className="font-medium text-slate-900">Context Loaded</p>
                <p>
                  Ask about KSE-100 market regime, {focusedSymbol || 'any PSX equity'}, recent geopolitical RSS sentiment, or risk exposure in your virtual portfolio.
                </p>
                <p className="text-[11px] text-slate-500">
                  Disclaimer: Responses explain uncertainty and distinguish verified market data from quantitative model estimates. Not investment advice.
                </p>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`text-xs leading-relaxed p-3 rounded-md border ${
                  m.role === 'user'
                    ? 'bg-blue-50/70 border-blue-200 text-slate-900 ml-6'
                    : 'bg-white border-slate-200 text-slate-800 mr-4'
                }`}
              >
                <div className="text-[10px] font-mono text-slate-500 mb-1">
                  {m.role === 'user' ? 'ANALYST' : `QUANTIVA ASSISTANT (${m.model || 'gemini'})`}
                </div>
                <div className="whitespace-pre-wrap">{m.text}</div>
              </div>
            ))}

            {loading && (
              <div className="text-xs text-slate-500 italic px-2">
                Retrieving authorized market and news context...
              </div>
            )}

            {error && <ErrorBanner message={error} />}
          </>
        )}
      </div>

      {isAuthenticated && (
        <form onSubmit={handleSend} className="p-3 border-t border-slate-200 bg-white flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={1200}
            placeholder={
              focusedSymbol
                ? `Ask about ${focusedSymbol}, regime, or portfolio risk...`
                : 'Ask about PSX regime, signals, or macro news...'
            }
            className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="Send message"
            className="px-3 py-2 bg-blue-700 text-white rounded-md hover:bg-blue-800 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      )}
    </aside>
  );
}
