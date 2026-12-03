import React from 'react';
import { ArrowUpRight, Cpu, Trash2 } from 'lucide-react';
import type { InvestigationDoc, InvestigationResult } from '../types/quantiva.ts';
import { EmptyState, Panel, formatShortDate } from '../components/ui/Primitives.tsx';

interface InvestigationHistoryViewProps {
  isAuthenticated: boolean;
  onSignIn: () => void;
  savedInvestigations: InvestigationDoc[];
  sessionInvestigations: InvestigationResult[];
  onOpenInvestigation: (result: InvestigationResult) => void;
  onDeleteSaved: (id: string) => Promise<void>;
  onNavigateAgent: () => void;
}

export function InvestigationHistoryView({
  isAuthenticated,
  onSignIn,
  savedInvestigations,
  sessionInvestigations,
  onOpenInvestigation,
  onDeleteSaved,
  onNavigateAgent,
}: InvestigationHistoryViewProps) {
  const handleReopenSaved = (docItem: InvestigationDoc) => {
    try {
      const parsed = JSON.parse(docItem.reportJson) as InvestigationResult;
      onOpenInvestigation(parsed);
    } catch {
      // Fallback if JSON is unexpectedly truncated
    }
  };

  return (
    <div className="space-y-6">
      <Panel
        title="Saved Investigation History (Firestore)"
        subtitle={
          isAuthenticated
            ? 'Persisted private research investigations isolated to your authenticated account.'
            : 'Sign in with Google to save and reopen AI agent investigations across sessions.'
        }
        action={
          <button
            type="button"
            onClick={onNavigateAgent}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
          >
            <Cpu className="w-3.5 h-3.5" /> New Investigation
          </button>
        }
      >
        {!isAuthenticated ? (
          <EmptyState
            title="Sign In to Persist Investigations"
            description="Public demo runs appear in Session History below. Sign in with Google to store reports permanently in Firestore."
            action={
              <button
                type="button"
                onClick={onSignIn}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                Sign In with Google
              </button>
            }
          />
        ) : savedInvestigations.length === 0 ? (
          <EmptyState
            title="No Saved Investigations Yet"
            description="Run an autonomous investigation in AI Intelligence and click 'Save Investigation' to store it here."
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {savedInvestigations.map((item) => (
              <div
                key={item.id}
                className="py-3.5 first:pt-0 last:pb-0 flex flex-wrap items-start justify-between gap-4"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-500">
                    <span>{item.dataMode}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.toolsUsedCount} tool calls</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.sourceCount} sources</span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900">{item.question}</div>
                  <p className="text-xs text-slate-600 line-clamp-2">{item.executiveSummary}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleReopenSaved(item)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100"
                  >
                    Reopen <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSaved(item.id)}
                    aria-label="Delete saved investigation"
                    className="p-1.5 text-slate-400 hover:text-red-700 rounded transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel
        title="Current Browser Session Investigations"
        subtitle="Recent agent runs executed during this session (available without authentication for Buildathon demos)"
      >
        {sessionInvestigations.length === 0 ? (
          <EmptyState
            title="No Investigations Run in This Session"
            description="Start an investigation in AI Intelligence to inspect tool calls and reports here."
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {sessionInvestigations.map((inv) => (
              <div
                key={inv.investigationId}
                className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-start justify-between gap-4"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-500">
                    <span>{inv.dataMode}</span>
                    <span aria-hidden="true">·</span>
                    <span>{inv.toolActivity.length} tools</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatShortDate(inv.createdAt)}</span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900">{inv.question}</div>
                  <p className="text-xs text-slate-600 line-clamp-2">
                    {inv.report.executiveSummary}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenInvestigation(inv)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 shrink-0"
                >
                  Open Report <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
