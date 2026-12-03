import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  BookmarkPlus,
  ChevronDown,
  ChevronRight,
  Cpu,
  ExternalLink,
  Play,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { fetchAgentToolsApi, runAgentInvestigationApi } from '../lib/api.ts';
import type {
  InvestigationResult,
  TickerWithSignal,
  ToolExecutionTrace,
} from '../types/quantiva.ts';
import {
  EmptyState,
  ErrorBanner,
  Panel,
  formatShortDate,
} from '../components/ui/Primitives.tsx';

const SUGGESTED_PROMPTS = [
  "Investigate how PKR depreciation and rising oil prices could affect Pakistan's stock market. Which sectors should investors monitor?",
  'Why is the KSE-100 moving today and what does PSX breadth show?',
  'Explain the possible impact of an SBP interest-rate decision on PSX banking, cement, and power sectors.',
  'Investigate the latest economic and geopolitical news developments affecting PSX.',
  'Compare recent Brent crude and USD/PKR movements with 2-year historical drawdowns for OGDC.KA and PSO.KA.',
];

interface IntelligenceAgentViewProps {
  universe: TickerWithSignal[];
  isAuthenticated: boolean;
  onSignIn: () => void;
  getIdToken: () => Promise<string | null>;
  activeInvestigation: InvestigationResult | null;
  onInvestigationComplete: (result: InvestigationResult) => void;
  onSaveInvestigation: (result: InvestigationResult) => Promise<string>;
  savedIds: Set<string>;
  onSelectTicker: (symbol: string) => void;
  initialPrompt?: string | null;
  onConsumeInitialPrompt?: () => void;
}

export function IntelligenceAgentView({
  universe,
  isAuthenticated,
  onSignIn,
  getIdToken,
  activeInvestigation,
  onInvestigationComplete,
  onSaveInvestigation,
  savedIds,
  onSelectTicker,
  initialPrompt,
  onConsumeInitialPrompt,
}: IntelligenceAgentViewProps) {
  const [question, setQuestion] = useState(SUGGESTED_PROMPTS[0]);
  const [focusedSymbol, setFocusedSymbol] = useState<string>('');
  const [demoMode, setDemoMode] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const [showRegisteredTools, setShowRegisteredTools] = useState(false);
  const [registeredTools, setRegisteredTools] = useState<{
    orchestrator: string;
    tools: Array<{ name: string; description: string }>;
  } | null>(null);

  useEffect(() => {
    fetchAgentToolsApi()
      .then((res) => setRegisteredTools(res))
      .catch(() => {
        // Non-critical tool metadata panel
      });
  }, []);

  useEffect(() => {
    if (initialPrompt) {
      setQuestion(initialPrompt);
      onConsumeInitialPrompt?.();
    }
  }, [initialPrompt, onConsumeInitialPrompt]);

  const executeInvestigation = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (trimmed.length < 6 || running) return;
    setRunning(true);
    setError(null);
    setSaveMessage(null);
    setExpandedTools({});

    try {
      const token = isAuthenticated ? await getIdToken() : null;
      const result = await runAgentInvestigationApi(
        {
          question: trimmed,
          focusedSymbol: focusedSymbol || undefined,
          demoMode,
        },
        token
      );
      onInvestigationComplete(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to execute AI agent investigation.');
    } finally {
      setRunning(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeInvestigation(question);
  };

  const handleSave = async () => {
    if (!activeInvestigation || saving) return;
    if (!isAuthenticated) {
      onSignIn();
      return;
    }
    setSaving(true);
    setSaveMessage(null);
    try {
      await onSaveInvestigation(activeInvestigation);
      setSaveMessage('Investigation saved to your Investigation History.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save investigation.');
    } finally {
      setSaving(false);
    }
  };

  const toggleTrace = (id: string) => {
    setExpandedTools((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const statusStyle = (status: ToolExecutionTrace['status']) => {
    if (status === 'SUCCESS') return 'text-emerald-800 bg-emerald-50 border-emerald-200';
    if (status === 'PARTIAL') return 'text-blue-800 bg-blue-50 border-blue-200';
    if (status === 'UNAVAILABLE') return 'text-amber-800 bg-amber-50 border-amber-200';
    return 'text-red-800 bg-red-50 border-red-200';
  };

  const isAlreadySaved = activeInvestigation
    ? savedIds.has(activeInvestigation.investigationId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120))
    : false;

  return (
    <div className="space-y-6">
      {/* Explicit Demo Mode Banner */}
      {(demoMode || activeInvestigation?.dataMode === 'DEMO') && (
        <div
          role="status"
          className="flex items-center gap-3 px-4 py-3 bg-amber-50 border border-amber-300 rounded-lg text-xs text-amber-950 font-medium"
        >
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            DEMO DATA — NOT LIVE MARKET DATA: Demo Mode uses an illustrative labeled snapshot for offline or presentation testing. Switch to Live Market Feeds to inspect real Yahoo Finance and RSS data.
          </span>
        </div>
      )}

      {/* Agent Investigation Console */}
      <Panel
        title="Quantiva Autonomous Financial Intelligence Agent"
        subtitle="Gemini Function Calling investigates PSX market feeds, macro benchmarks, RSS news, sector transmission channels, and historical drawdowns before synthesizing a structured report."
        action={
          <button
            type="button"
            onClick={() => setShowRegisteredTools((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>{registeredTools ? `${registeredTools.tools.length} Agent Tools` : 'Agent Tools'}</span>
          </button>
        }
      >
        {showRegisteredTools && registeredTools && (
          <div className="mb-5 p-4 bg-slate-50 border border-slate-200 rounded-md space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900">
                Orchestrator: {registeredTools.orchestrator}
              </span>
              <span className="text-slate-500">All tool inputs &amp; outputs schema-validated</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {registeredTools.tools.map((t) => (
                <div key={t.name} className="p-2.5 bg-white border border-slate-200 rounded text-xs">
                  <div className="font-mono font-semibold text-blue-800">{t.name}</div>
                  <div className="text-slate-600 mt-0.5 leading-relaxed">{t.description}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="agent-question" className="block text-xs font-medium text-slate-700 mb-1.5">
              Research Question or Market Event to Investigate
            </label>
            <textarea
              id="agent-question"
              rows={3}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={1200}
              placeholder="Ask about KSE-100 movements, PKR depreciation, Brent crude oil shocks, SBP rates, or specific PSX companies..."
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-2">
                <label htmlFor="focus-ticker" className="text-slate-600 font-medium">
                  Focus Ticker:
                </label>
                <select
                  id="focus-ticker"
                  value={focusedSymbol}
                  onChange={(e) => setFocusedSymbol(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white font-mono text-xs"
                >
                  <option value="">Auto-detect from question</option>
                  {universe.map(({ quote }) => (
                    <option key={quote.symbol} value={quote.symbol}>
                      {quote.symbol} — {quote.name}
                    </option>
                  ))}
                </select>
              </div>

              <label className="inline-flex items-center gap-2 px-2.5 py-1.5 border border-slate-200 rounded-md bg-slate-50 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={demoMode}
                  onChange={(e) => setDemoMode(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                <span className="font-medium text-slate-700">Use Labeled Demo Mode</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={running || question.trim().length < 6}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              {running ? 'Agent Investigating...' : 'Run Autonomous Investigation'}
            </button>
          </div>
        </form>

        {/* Suggested Prompts */}
        <div className="mt-5 pt-4 border-t border-slate-100">
          <div className="text-[11px] font-medium text-slate-500 mb-2">
            Suggested Buildathon &amp; PSX Investigation Prompts
          </div>
          <div className="flex flex-wrap gap-2">
            {SUGGESTED_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={running}
                onClick={() => {
                  setQuestion(prompt);
                  void executeInvestigation(prompt);
                }}
                className="text-left px-3 py-1.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 hover:border-slate-300 transition-colors disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      </Panel>

      {error && <ErrorBanner message={error} />}
      {saveMessage && (
        <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800">
          {saveMessage}
        </div>
      )}

      {running && (
        <Panel
          title="Agent Reasoning & Tool Execution in Progress"
          subtitle="Gemini is autonomously selecting backend market, macro, news, and sector tools..."
        >
          <div className="space-y-2.5 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-blue-700 animate-spin" />
              <span>Running multi-step tool calls against Quantiva backend data providers...</span>
            </div>
            <div className="h-2 bg-slate-100 rounded overflow-hidden">
              <div className="h-full w-1/2 bg-blue-700 animate-pulse" />
            </div>
          </div>
        </Panel>
      )}

      {!running && !activeInvestigation && (
        <EmptyState
          title="Ready for Autonomous Investigation"
          description="Submit a PSX, FX, commodity, or monetary policy question above (or click a suggested Buildathon prompt) to watch the Gemini agent call backend tools and build a cited report."
        />
      )}

      {!running && activeInvestigation && (
        <div className="space-y-6">
          {/* Investigation Header Metadata & Save Action */}
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 max-w-3xl">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-500">
                  <span>ID: {activeInvestigation.investigationId}</span>
                  <span aria-hidden="true">·</span>
                  <span>Model: {activeInvestigation.model}</span>
                  <span aria-hidden="true">·</span>
                  <span>Mode: {activeInvestigation.dataMode}</span>
                  <span aria-hidden="true">·</span>
                  <span>{(activeInvestigation.durationMs / 1000).toFixed(1)}s</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatShortDate(activeInvestigation.createdAt)}</span>
                </div>
                <h2 className="text-base font-semibold text-slate-900">
                  {activeInvestigation.question}
                </h2>
              </div>

              <button
                type="button"
                onClick={handleSave}
                disabled={saving || isAlreadySaved}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap ${
                  isAlreadySaved
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                } disabled:opacity-60`}
              >
                {isAlreadySaved ? (
                  <>
                    <BookmarkCheck className="w-3.5 h-3.5" /> Saved to History
                  </>
                ) : (
                  <>
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    {isAuthenticated ? (saving ? 'Saving...' : 'Save Investigation') : 'Sign In to Save'}
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Expandable Tool Activity Trace */}
          <Panel
            title={`Autonomous Tool Activity (${activeInvestigation.toolActivity.length} calls)`}
            subtitle="Inspect which backend tools Gemini chose to execute, execution status, data timestamps, and raw evidence."
          >
            {activeInvestigation.toolActivity.length === 0 ? (
              <p className="text-xs text-slate-500">No backend tool calls were recorded.</p>
            ) : (
              <div className="space-y-2.5">
                {activeInvestigation.toolActivity.map((trace) => {
                  const isOpen = Boolean(expandedTools[trace.id]);
                  return (
                    <div
                      key={trace.id}
                      className="border border-slate-200 rounded-md bg-slate-50/60 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => toggleTrace(trace.id)}
                        className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-slate-100/70 transition-colors"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          {isOpen ? (
                            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-mono text-slate-400">
                                Step {trace.step}
                              </span>
                              <span className="text-xs font-mono font-semibold text-blue-800">
                                {trace.toolName}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 text-[10px] font-mono font-medium rounded border ${statusStyle(
                                  trace.status
                                )}`}
                              >
                                {trace.status}
                              </span>
                              <span className="text-[11px] font-mono text-slate-500">
                                {trace.dataStatus}
                              </span>
                            </div>
                            <p className="text-xs text-slate-700 mt-1">{trace.whyCalled}</p>
                            <p className="text-xs text-slate-500 mt-0.5">{trace.summary}</p>
                          </div>
                        </div>

                        <div className="text-right text-[11px] font-mono text-slate-500 shrink-0">
                          <div>{trace.durationMs} ms</div>
                          <div>{formatShortDate(trace.timestamp)}</div>
                        </div>
                      </button>

                      {isOpen && (
                        <div className="px-4 py-3 border-t border-slate-200 bg-white space-y-2 text-xs">
                          <div>
                            <span className="font-semibold text-slate-700">Source: </span>
                            <span className="text-slate-600">{trace.source}</span>
                          </div>
                          <div>
                            <div className="font-semibold text-slate-700 mb-1">Validated Arguments:</div>
                            <pre className="p-2.5 bg-slate-50 border border-slate-200 rounded text-[11px] font-mono overflow-x-auto text-slate-800">
                              {JSON.stringify(trace.args, null, 2)}
                            </pre>
                          </div>
                          {trace.rawOutput !== undefined && (
                            <div>
                              <div className="font-semibold text-slate-700 mb-1">
                                Retrieved Tool Output:
                              </div>
                              <pre className="p-2.5 bg-slate-50 border border-slate-200 rounded text-[11px] font-mono overflow-x-auto max-h-72 text-slate-800">
                                {JSON.stringify(trace.rawOutput, null, 2)}
                              </pre>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          {/* 1. Executive Summary & 2. What the Agent Investigated */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Panel
              className="lg:col-span-2"
              title="1. Executive Summary"
              subtitle="Evidence-backed synthesis distinguishing observed facts from analytical interpretations"
            >
              <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                {activeInvestigation.report.executiveSummary}
              </p>
            </Panel>

            <Panel
              title="2. What the Agent Investigated"
              subtitle="Autonomous sub-tasks planned & executed"
            >
              <ul className="space-y-2 text-xs text-slate-700 list-disc pl-4">
                {activeInvestigation.report.whatAgentInvestigated.map((item, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {item}
                  </li>
                ))}
              </ul>
            </Panel>
          </div>

          {/* 3. Market & Economic Context & 4. Relevant News & Events */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Panel
              title="3. Market & Economic Context"
              subtitle="Retrieved PSX, FX, and commodity facts with explicit unavailable-data disclosures"
            >
              <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                {activeInvestigation.report.marketAndEconomicContext}
              </p>
            </Panel>

            <Panel
              title="4. Relevant News & Events"
              subtitle="Verified headlines and original source links retrieved during investigation"
            >
              {activeInvestigation.report.relevantNewsAndEvents.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No direct news items matched the query or RSS feeds were unavailable.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 space-y-3">
                  {activeInvestigation.report.relevantNewsAndEvents.map((ev, idx) => (
                    <div key={idx} className="pt-3 first:pt-0 text-xs">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700">{ev.publisher}</span>
                        <span className="font-mono">{ev.publishedAt}</span>
                      </div>
                      {ev.url && ev.url.startsWith('http') ? (
                        <a
                          href={ev.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex items-start gap-1 font-semibold text-blue-800 hover:underline"
                        >
                          <span>{ev.headline}</span>
                          <ExternalLink className="w-3 h-3 shrink-0 mt-0.5" />
                        </a>
                      ) : (
                        <div className="mt-1 font-semibold text-slate-900">{ev.headline}</div>
                      )}
                      <p className="text-slate-600 mt-1 leading-relaxed">{ev.takeaway}</p>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>

          {/* 5. Potentially Affected Sectors */}
          <Panel
            title="5. Potentially Affected Sectors"
            subtitle="Separates retrieved sector price observations from analytical transmission mechanisms (not guaranteed outcomes)"
          >
            {activeInvestigation.report.potentiallyAffectedSectors.length === 0 ? (
              <p className="text-xs text-slate-500">
                No specific sector exposure matrix was generated for this query.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeInvestigation.report.potentiallyAffectedSectors.map((sec, idx) => {
                  const dirColor =
                    sec.exposureDirection === 'Positive'
                      ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                      : sec.exposureDirection === 'Negative'
                        ? 'text-red-800 bg-red-50 border-red-200'
                        : 'text-slate-700 bg-slate-100 border-slate-200';
                  return (
                    <div
                      key={idx}
                      className="p-4 border border-slate-200 rounded-md bg-slate-50/40 space-y-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">{sec.sector}</span>
                        <span
                          className={`px-2 py-0.5 text-[11px] font-mono font-medium rounded border ${dirColor}`}
                        >
                          {sec.exposureDirection}
                        </span>
                      </div>

                      <div>
                        <span className="font-semibold text-slate-800">Verified Observation: </span>
                        <span className="text-slate-600">{sec.verifiedContext}</span>
                      </div>

                      <div>
                        <span className="font-semibold text-slate-800">
                          Analytical Mechanism:{' '}
                        </span>
                        <span className="text-slate-600">{sec.analyticalMechanism}</span>
                      </div>

                      {sec.keyTickers.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span className="text-slate-500">Inspect Tickers:</span>
                          {sec.keyTickers.map((sym) => (
                            <button
                              key={sym}
                              type="button"
                              onClick={() => onSelectTicker(sym)}
                              className="px-2 py-0.5 font-mono text-[11px] font-medium text-blue-800 bg-white border border-slate-200 rounded hover:border-blue-400"
                            >
                              {sym}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          {/* 6. Bullish and Bearish Considerations */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Panel
              title="6A. Bullish / Positive Considerations"
              subtitle="Supporting tailwinds and upside offsets"
            >
              <ul className="space-y-2 text-xs text-slate-700 list-disc pl-4">
                {activeInvestigation.report.bullishConsiderations.map((item, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {item}
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel
              title="6B. Bearish / Downside Considerations"
              subtitle="Headwinds and pressure points"
            >
              <ul className="space-y-2 text-xs text-slate-700 list-disc pl-4">
                {activeInvestigation.report.bearishConsiderations.map((item, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {item}
                  </li>
                ))}
              </ul>
            </Panel>
          </div>

          {/* 7. Risks & Uncertainties and 8. Sources & Timestamps */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Panel
              title="7. Risks, Limitations & Uncertainties"
              subtitle="Missing data disclosures and correlation-vs-causation caveats"
            >
              <ul className="space-y-2 text-xs text-slate-700 list-disc pl-4">
                {activeInvestigation.report.risksAndUncertainties.map((r, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {r}
                  </li>
                ))}
                {activeInvestigation.limitations.map((lim, idx) => (
                  <li key={`lim_${idx}`} className="leading-relaxed text-amber-800">
                    Data Limitation: {lim}
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel
              title="8. Sources & Timestamps"
              subtitle="Audit trail of every feed and analytical benchmark referenced"
            >
              {activeInvestigation.report.sourcesAndTimestamps.length === 0 ? (
                <p className="text-xs text-slate-500">No external sources logged.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs max-h-72 overflow-y-auto">
                  {activeInvestigation.report.sourcesAndTimestamps.map((src, idx) => (
                    <div key={idx} className="py-2 first:pt-0 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900">
                          {src.url && src.url.startsWith('http') ? (
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-800 hover:underline inline-flex items-center gap-1"
                            >
                              <span>{src.title}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ) : (
                            src.title
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {src.publisher} · {src.dataType}
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 shrink-0">
                        {formatShortDate(src.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>

          {/* Financial Safety Disclaimer */}
          <div className="flex items-start gap-2.5 px-4 py-3 bg-slate-100 border border-slate-200 rounded-md text-[11px] text-slate-600">
            <ShieldAlert className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
            <span>{activeInvestigation.report.disclaimer}</span>
          </div>
        </div>
      )}
    </div>
  );
}
