import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Search } from 'lucide-react';
import { fetchNewsFeed, type NewsFeedResponse } from '../lib/api.ts';
import {
  EmptyState,
  ErrorBanner,
  Panel,
  SentimentText,
  TableSkeleton,
  formatShortDate,
} from '../components/ui/Primitives.tsx';

const CATEGORIES = [
  'All',
  'PSX',
  'Global markets',
  'Economy',
  'Geopolitics',
  'Banking',
  'Energy',
  'Technology',
];

export function IntelligenceFeedView({
  onSelectTicker,
}: {
  onSelectTicker: (symbol: string) => void;
}) {
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'impact' | 'newest'>('impact');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<NewsFeedResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchNewsFeed({
        category,
        search: search.trim() || undefined,
        sort,
        page,
        limit: 12,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch intelligence feed.');
    } finally {
      setLoading(false);
    }
  }, [category, search, sort, page]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  return (
    <div className="space-y-6">
      <Panel
        title="Financial & Geopolitical Intelligence Feed"
        subtitle="Live RSS ingestion from Dawn Business, Business Recorder, Al Jazeera, BBC Business, and WSJ Markets · Scored via Trie keyword detection"
      >
        {/* Filter & Search Bar */}
        <div className="space-y-3 mb-5">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategory(cat);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  category === cat
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Filter by headline, source, or ticker..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500">Sort:</span>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as 'impact' | 'newest')}
                className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white text-slate-700"
              >
                <option value="impact">Impact Priority</option>
                <option value="newest">Most Recent</option>
              </select>
            </div>
          </div>

          {data?.feedStatus && (
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 pt-1">
              <span>Sources:</span>
              {data.feedStatus.map((fs) => (
                <span key={fs.source}>
                  {fs.source} ({fs.status === 'OK' ? `${fs.count}` : 'unavailable'})
                </span>
              ))}
            </div>
          )}
        </div>

        {error && <ErrorBanner message={error} onRetry={loadFeed} />}

        {loading && !data ? (
          <TableSkeleton rows={6} />
        ) : !data || data.articles.length === 0 ? (
          <EmptyState
            title="No Matching Intelligence Articles"
            description="No verified RSS articles matched your selected category or search query."
          />
        ) : (
          <div className="space-y-4">
            <div className="divide-y divide-slate-100">
              {data.articles.map((art) => (
                <article key={art.id} className="py-3.5 first:pt-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-800">{art.source}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatShortDate(art.publishedAt)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{art.categories.join(', ')}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span>Impact: {art.estimatedImpact}</span>
                      <span aria-hidden="true">·</span>
                      <SentimentText sentiment={art.sentiment} score={art.sentimentScore} />
                    </div>
                  </div>

                  <a
                    href={art.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group mt-1.5 inline-flex items-start gap-1.5 text-sm font-semibold text-slate-900 hover:text-blue-700"
                  >
                    <span>{art.title}</span>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700 shrink-0 mt-1" />
                  </a>

                  {art.summary && (
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed line-clamp-2">
                      {art.summary}
                    </p>
                  )}

                  {(art.relatedTickers.length > 0 || art.matchedKeywords.length > 0) && (
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                      {art.relatedTickers.length > 0 && (
                        <div className="flex items-center gap-1.5">
                          <span>Tickers:</span>
                          {art.relatedTickers.map((sym) => (
                            <button
                              key={sym}
                              type="button"
                              onClick={() => onSelectTicker(sym)}
                              className="font-mono font-medium text-blue-700 hover:underline"
                            >
                              {sym}
                            </button>
                          ))}
                        </div>
                      )}
                      {art.matchedKeywords.length > 0 && (
                        <span>Keywords: {art.matchedKeywords.join(', ')}</span>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs text-slate-600">
              <span>
                Page {data.page} of {data.totalPages} ({data.total} articles)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 border border-slate-200 rounded hover:bg-slate-50 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= data.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1.5 border border-slate-200 rounded hover:bg-slate-50 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}
