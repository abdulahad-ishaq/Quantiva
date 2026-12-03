import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bookmark,
  Briefcase,
  Cpu,
  FileText,
  Filter,
  Globe,
  History,
  LayoutDashboard,
  Lock,
  LogIn,
  Menu,
  MessageSquare,
  Newspaper,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import { AssistantPanel } from './components/AssistantPanel.tsx';
import { useAuth } from './contexts/AuthContext.tsx';
import { fetchMarketOverview, fetchNewsFeed } from './lib/api.ts';
import type {
  InvestigationResult,
  MarketOverviewPayload,
  NewsArticle,
} from './types/quantiva.ts';
import { BacktestingView } from './views/BacktestingView.tsx';
import { IntelligenceAgentView } from './views/IntelligenceAgentView.tsx';
import { IntelligenceFeedView } from './views/IntelligenceFeedView.tsx';
import { InvestigationHistoryView } from './views/InvestigationHistoryView.tsx';
import { MarketsView } from './views/MarketsView.tsx';
import { OverviewView } from './views/OverviewView.tsx';
import { PaperTradingView } from './views/PaperTradingView.tsx';
import { ReportsView } from './views/ReportsView.tsx';
import { ScreenerView } from './views/ScreenerView.tsx';
import { SettingsView } from './views/SettingsView.tsx';
import { WatchlistView } from './views/WatchlistView.tsx';

type NavTab =
  | 'overview'
  | 'agent'
  | 'history'
  | 'markets'
  | 'watchlist'
  | 'feed'
  | 'screener'
  | 'backtesting'
  | 'paper'
  | 'reports'
  | 'settings';

export default function App() {
  const {
    user,
    authReady,
    authLoading,
    authError,
    profile,
    preferences,
    entitlements,
    watchlistItems,
    alerts,
    portfolios,
    activePortfolioId,
    setActivePortfolioId,
    positions,
    transactions,
    reports,
    investigations,
    signInWithGoogle,
    signOutUser,
    getIdToken,
    addWatchlistTicker,
    removeWatchlistTicker,
    createAlert,
    archiveAlert,
    createPaperPortfolio,
    executeValidatedPaperTrade,
    saveReport,
    deleteReport,
    saveInvestigation,
    deleteInvestigation,
    updatePreferences,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);

  const [activeInvestigation, setActiveInvestigation] = useState<InvestigationResult | null>(null);
  const [sessionInvestigations, setSessionInvestigations] = useState<InvestigationResult[]>([]);
  const [pendingAgentPrompt, setPendingAgentPrompt] = useState<string | null>(null);

  const [overview, setOverview] = useState<MarketOverviewPayload | null>(null);
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [loadingMarket, setLoadingMarket] = useState(true);
  const [marketError, setMarketError] = useState<string | null>(null);

  const loadMarketData = useCallback(async () => {
    setLoadingMarket(true);
    setMarketError(null);
    try {
      const [ov, news] = await Promise.all([
        fetchMarketOverview(),
        fetchNewsFeed({ sort: 'impact', limit: 15 }),
      ]);
      setOverview(ov);
      setArticles(news.articles);
    } catch (err) {
      setMarketError(
        err instanceof Error ? err.message : 'Unable to retrieve market intelligence.'
      );
    } finally {
      setLoadingMarket(false);
    }
  }, []);

  useEffect(() => {
    void loadMarketData();
  }, [loadMarketData]);

  const handleOpenTicker = (symbol: string) => {
    setSelectedSymbol(symbol);
    setActiveTab('markets');
    setMobileNavOpen(false);
  };

  const handleToggleWatchlist = async (item: {
    symbol: string;
    exchange: 'PSX' | 'GLOBAL';
    companyName: string;
    isSaved: boolean;
  }) => {
    if (item.isSaved) {
      await removeWatchlistTicker(item.symbol);
    } else {
      await addWatchlistTicker({
        symbol: item.symbol,
        exchange: item.exchange,
        companyName: item.companyName,
      });
    }
  };

  const handleRunAgentPrompt = (prompt: string) => {
    setPendingAgentPrompt(prompt);
    setActiveTab('agent');
    setMobileNavOpen(false);
  };

  const handleInvestigationComplete = (result: InvestigationResult) => {
    setActiveInvestigation(result);
    setSessionInvestigations((prev) => [
      result,
      ...prev.filter((item) => item.investigationId !== result.investigationId).slice(0, 14),
    ]);
  };

  const handleOpenInvestigation = (result: InvestigationResult) => {
    setActiveInvestigation(result);
    setActiveTab('agent');
    setMobileNavOpen(false);
  };

  const savedInvestigationIds = new Set(investigations.map((inv) => inv.id));

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    locked?: boolean;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'agent', label: 'AI Intelligence', icon: Cpu },
    { id: 'history', label: 'Investigation History', icon: History },
    { id: 'markets', label: 'Markets', icon: Globe },
    { id: 'watchlist', label: 'Watchlist', icon: Bookmark },
    { id: 'feed', label: 'Intelligence Feed', icon: Newspaper },
    { id: 'screener', label: 'PSX Screener', icon: Filter },
    {
      id: 'backtesting',
      label: 'Backtesting',
      icon: BarChart3,
      locked: !entitlements.allowAdvancedBacktesting,
    },
    {
      id: 'paper',
      label: 'Paper Trading',
      icon: Briefcase,
      locked: !entitlements.allowPaperTrading,
    },
    {
      id: 'reports',
      label: 'Reports',
      icon: FileText,
      locked: !entitlements.allowCsvExport,
    },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label || 'Overview';
  const activePortfolio = portfolios.find((p) => p.id === activePortfolioId) || null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
        />
      )}

      {/* Primary Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 bg-white border-r border-slate-200 flex flex-col transition-transform duration-150 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200">
          <div className="flex items-center gap-2 min-w-0">
            <Activity className="w-4 h-4 text-blue-700 shrink-0" />
            <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              Quantiva
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close menu"
            className="p-1 text-slate-500 lg:hidden"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav aria-label="Primary" className="flex-1 p-3 space-y-0.5 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id !== 'markets') setSelectedSymbol(null);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.locked && (
                  <Lock
                    className={`w-3 h-3 shrink-0 ${
                      isActive ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs">
          {!authReady ? (
            <div className="text-slate-400">Checking session...</div>
          ) : user ? (
            <div className="space-y-1">
              <div className="font-medium text-slate-900 truncate">
                {profile?.displayName || user.email}
              </div>
              <div className="text-[11px] text-slate-500">
                {entitlements.label} Tier · PSX Focus
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={signInWithGoogle}
              disabled={authLoading}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
            >
              <LogIn className="w-3.5 h-3.5" />
              {authLoading ? 'Signing in...' : 'Sign In'}
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Top Header */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="p-1.5 text-slate-600 hover:text-slate-900 lg:hidden"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span className="text-slate-400 hidden sm:inline">Terminal</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="text-sm font-semibold text-slate-900 truncate">
                {activeTab === 'markets' && selectedSymbol
                  ? `${activeNavLabel} / ${selectedSymbol}`
                  : activeNavLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={loadMarketData}
              disabled={loadingMarket}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingMarket ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('agent')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                activeTab === 'agent'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 bg-white border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">AI Intelligence</span>
            </button>

            <button
              type="button"
              onClick={() => setAssistantOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>AI Assistant</span>
            </button>
          </div>
        </header>

        {authError && (
          <div className="px-4 sm:px-6 pt-4">
            <div className="px-4 py-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
              {authError}
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              overview={overview}
              articles={articles}
              loading={loadingMarket}
              error={marketError}
              onRetry={loadMarketData}
              onSelectTicker={handleOpenTicker}
              onNavigate={(tab) => setActiveTab(tab as NavTab)}
              watchlistItems={watchlistItems}
              isAuthenticated={Boolean(user)}
              onRunAgentPrompt={handleRunAgentPrompt}
              recentInvestigations={sessionInvestigations}
              onOpenInvestigation={handleOpenInvestigation}
            />
          )}

          {activeTab === 'agent' && (
            <IntelligenceAgentView
              universe={overview?.universe || []}
              isAuthenticated={Boolean(user)}
              onSignIn={signInWithGoogle}
              getIdToken={getIdToken}
              activeInvestigation={activeInvestigation}
              onInvestigationComplete={handleInvestigationComplete}
              onSaveInvestigation={saveInvestigation}
              savedIds={savedInvestigationIds}
              onSelectTicker={handleOpenTicker}
              initialPrompt={pendingAgentPrompt}
              onConsumeInitialPrompt={() => setPendingAgentPrompt(null)}
            />
          )}

          {activeTab === 'history' && (
            <InvestigationHistoryView
              isAuthenticated={Boolean(user)}
              onSignIn={signInWithGoogle}
              savedInvestigations={investigations}
              sessionInvestigations={sessionInvestigations}
              onOpenInvestigation={handleOpenInvestigation}
              onDeleteSaved={deleteInvestigation}
              onNavigateAgent={() => setActiveTab('agent')}
            />
          )}

          {activeTab === 'markets' && (
            <MarketsView
              universe={overview?.universe || []}
              selectedSymbol={selectedSymbol}
              onSelectSymbol={setSelectedSymbol}
              watchlistItems={watchlistItems}
              onToggleWatchlist={handleToggleWatchlist}
              isAuthenticated={Boolean(user)}
              allowGlobalMarkets={entitlements.allowGlobalMarkets}
            />
          )}

          {activeTab === 'watchlist' && (
            <WatchlistView
              isAuthenticated={Boolean(user)}
              onSignIn={signInWithGoogle}
              entitlements={entitlements}
              universe={overview?.universe || []}
              watchlistItems={watchlistItems}
              alerts={alerts}
              onAddTicker={addWatchlistTicker}
              onRemoveTicker={removeWatchlistTicker}
              onCreateAlert={createAlert}
              onArchiveAlert={archiveAlert}
              onSelectTicker={handleOpenTicker}
            />
          )}

          {activeTab === 'feed' && (
            <IntelligenceFeedView onSelectTicker={handleOpenTicker} />
          )}

          {activeTab === 'screener' && (
            <ScreenerView
              universe={overview?.universe || []}
              onSelectTicker={handleOpenTicker}
            />
          )}

          {activeTab === 'backtesting' && (
            <BacktestingView
              isAuthenticated={Boolean(user)}
              onSignIn={signInWithGoogle}
              getIdToken={getIdToken}
              universe={overview?.universe || []}
              entitlements={entitlements}
            />
          )}

          {activeTab === 'paper' && (
            <PaperTradingView
              isAuthenticated={Boolean(user)}
              onSignIn={signInWithGoogle}
              getIdToken={getIdToken}
              entitlements={entitlements}
              universe={overview?.universe || []}
              portfolios={portfolios}
              activePortfolioId={activePortfolioId}
              setActivePortfolioId={setActivePortfolioId}
              positions={positions}
              transactions={transactions}
              onCreatePortfolio={createPaperPortfolio}
              onExecuteValidatedTrade={executeValidatedPaperTrade}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              isAuthenticated={Boolean(user)}
              onSignIn={signInWithGoogle}
              entitlements={entitlements}
              overview={overview}
              articles={articles}
              reports={reports}
              onSaveReport={saveReport}
              onDeleteReport={deleteReport}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              isAuthenticated={Boolean(user)}
              onSignIn={signInWithGoogle}
              onSignOut={signOutUser}
              profile={profile}
              preferences={preferences}
              entitlements={entitlements}
              onUpdatePreferences={updatePreferences}
            />
          )}
        </main>
      </div>

      <AssistantPanel
        open={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        isAuthenticated={Boolean(user)}
        onSignIn={signInWithGoogle}
        getIdToken={getIdToken}
        entitlements={entitlements}
        focusedSymbol={selectedSymbol}
        activePortfolio={activePortfolio}
        positions={positions}
      />
    </div>
  );
}
