import { XMLParser } from 'fast-xml-parser';
import crypto from 'crypto';
import type { NewsArticle, SentimentLabel } from '../../src/types/quantiva.ts';
import { serverConfig } from '../config/env.ts';
import { LRUCache } from './cache.ts';
import { PSX_EQUITIES } from './psxUniverse.ts';
import { ArticlePriorityQueue, QUANTIVA_KEYWORD_TRIE } from './quantivaEngine.ts';

interface FeedSource {
  name: string;
  url: string;
  defaultCategory: string;
}

const RSS_FEEDS: FeedSource[] = [
  {
    name: 'Dawn Business',
    url: 'https://www.dawn.com/feeds/business',
    defaultCategory: 'PSX',
  },
  {
    name: 'Business Recorder',
    url: 'https://www.brecorder.com/feeds/latest-news',
    defaultCategory: 'Economy',
  },
  {
    name: 'Al Jazeera',
    url: 'https://www.aljazeera.com/xml/rss/all.xml',
    defaultCategory: 'Geopolitics',
  },
  {
    name: 'BBC Business',
    url: 'https://feeds.bbci.co.uk/news/business/rss.xml',
    defaultCategory: 'Global markets',
  },
  {
    name: 'WSJ Markets',
    url: 'https://feeds.a.dj.com/rss/RSSMarketsMain.xml',
    defaultCategory: 'Global markets',
  },
];

const newsCache = new LRUCache<string, { articles: NewsArticle[]; feedStatus: FeedHealth[] }>(
  10,
  180_000
);

export interface FeedHealth {
  source: string;
  status: 'OK' | 'UNAVAILABLE';
  count: number;
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
});

function stripHtml(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&middot;/gi, '·')
    .replace(/&rsquo;|&lsquo;|&#8217;|&#8216;/gi, "'")
    .replace(/&rdquo;|&ldquo;|&#8220;|&#8221;/gi, '"')
    .replace(/&mdash;|&ndash;|&#8211;|&#8212;/gi, '-')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

const POSITIVE_WORDS = new Set([
  'growth',
  'gain',
  'gains',
  'surge',
  'rises',
  'rose',
  'profit',
  'profits',
  'upgrade',
  'bullish',
  'recovery',
  'stabilize',
  'approval',
  'surplus',
  'expansion',
  'ease',
  'eases',
  'optimism',
  'rebound',
]);

const NEGATIVE_WORDS = new Set([
  'loss',
  'losses',
  'drop',
  'drops',
  'fell',
  'decline',
  'slump',
  'crisis',
  'risk',
  'default',
  'inflation',
  'debt',
  'deficit',
  'conflict',
  'war',
  'sanctions',
  'downgrade',
  'pressure',
  'shortage',
  'plunge',
  'volatile',
  'uncertainty',
]);

function classifyArticle(
  title: string,
  summary: string,
  source: string,
  defaultCategory: string,
  url: string,
  publishedAt: string
): NewsArticle {
  const combined = `${title} ${summary}`;
  const lower = combined.toLowerCase();
  const trieMatches = QUANTIVA_KEYWORD_TRIE.scan(combined);

  const tokens = lower.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/);
  let lexSum = 0;
  let lexHits = 0;
  for (const tok of tokens) {
    if (POSITIVE_WORDS.has(tok)) {
      lexSum += 0.45;
      lexHits++;
    } else if (NEGATIVE_WORDS.has(tok)) {
      lexSum -= 0.45;
      lexHits++;
    }
  }

  let trieSum = 0;
  let trieWeight = 0;
  const categories = new Set<string>([defaultCategory]);
  const matchedKeywords: string[] = [];

  for (const m of trieMatches) {
    trieSum += m.polarity * m.weight;
    trieWeight += m.weight;
    categories.add(m.category);
    matchedKeywords.push(m.phrase);
  }

  if (/\b(bank|sbp|interest rate|policy rate|meezan|hbl|mcb|ubl)\b/.test(lower)) {
    categories.add('Banking');
  }
  if (/\b(oil|gas|petrol|lng|energy|power|ogdc|ppl|hubco|k-electric|brent)\b/.test(lower)) {
    categories.add('Energy');
  }
  if (/\b(tech|software|ai|it export|systems limited|trg)\b/.test(lower)) {
    categories.add('Technology');
  }
  if (/\b(psx|kse|pakistan|karachi|islamabad|fbr|imf)\b/.test(lower)) {
    categories.add('PSX');
  }

  const relatedTickers: string[] = [];
  const relatedSectors = new Set<string>();
  for (const eq of PSX_EQUITIES) {
    const baseTicker = eq.symbol.replace('.KA', '').toLowerCase();
    const shortName = eq.name.toLowerCase().split(' ').slice(0, 2).join(' ');
    if (lower.includes(baseTicker) || lower.includes(shortName)) {
      relatedTickers.push(eq.symbol);
      relatedSectors.add(eq.sector);
    }
  }

  const combinedScore =
    trieWeight > 0
      ? (trieSum / trieWeight) * 0.65 + (lexHits > 0 ? lexSum / lexHits : 0) * 0.35
      : lexHits > 0
        ? lexSum / lexHits
        : 0;

  const sentimentScore = Number(Math.max(-1, Math.min(1, combinedScore)).toFixed(3));
  const sentiment: SentimentLabel =
    sentimentScore >= 0.12 ? 'Positive' : sentimentScore <= -0.12 ? 'Negative' : 'Neutral';

  const ageHours = Math.max(
    0,
    (Date.now() - new Date(publishedAt).getTime()) / (1000 * 60 * 60)
  );
  const recencyBoost = Math.max(0, 1 - ageHours / 72);
  const impactScore = Number(
    (recencyBoost * 2.5 + trieWeight * 0.8 + relatedTickers.length * 1.2 + Math.abs(sentimentScore)).toFixed(3)
  );

  const estimatedImpact: 'High' | 'Medium' | 'Low' =
    impactScore >= 4.2 ? 'High' : impactScore >= 2.4 ? 'Medium' : 'Low';

  const id = crypto.createHash('sha1').update(`${source}:${url}:${title}`).digest('hex').slice(0, 16);

  return {
    id,
    title: title.slice(0, 240),
    summary: summary.slice(0, 420),
    url,
    source,
    publishedAt,
    categories: Array.from(categories),
    relatedTickers,
    relatedSectors: Array.from(relatedSectors),
    sentiment,
    sentimentScore,
    impactScore,
    estimatedImpact,
    matchedKeywords,
  };
}

async function fetchRssFeed(feed: FeedSource): Promise<{ articles: NewsArticle[]; health: FeedHealth }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);
  try {
    const res = await fetch(feed.url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Quantiva-IntelligenceFeed/1.0',
        Accept: 'application/rss+xml, application/xml, text/xml',
      },
    });
    if (!res.ok) {
      return { articles: [], health: { source: feed.name, status: 'UNAVAILABLE', count: 0 } };
    }
    const xml = await res.text();
    const parsed = xmlParser.parse(xml) as {
      rss?: { channel?: { item?: unknown } };
      feed?: { entry?: unknown };
    };

    const rawItems = parsed?.rss?.channel?.item ?? parsed?.feed?.entry ?? [];
    const itemList = Array.isArray(rawItems) ? rawItems : [rawItems];

    const articles: NewsArticle[] = [];
    for (const item of itemList.slice(0, 15)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const title = stripHtml(rec.title);
      const summary = stripHtml(rec.description ?? rec.summary ?? '');
      const rawLink =
        typeof rec.link === 'string'
          ? rec.link
          : rec.link && typeof rec.link === 'object'
            ? String((rec.link as Record<string, unknown>)['@_href'] || '')
            : '';
      const rawDate = String(rec.pubDate ?? rec.published ?? rec.updated ?? new Date().toISOString());
      const parsedDate = new Date(rawDate);
      const publishedAt = Number.isNaN(parsedDate.getTime())
        ? new Date().toISOString()
        : parsedDate.toISOString();

      if (title && rawLink.startsWith('http')) {
        articles.push(
          classifyArticle(title, summary, feed.name, feed.defaultCategory, rawLink, publishedAt)
        );
      }
    }

    return {
      articles,
      health: {
        source: feed.name,
        status: articles.length > 0 ? 'OK' : 'UNAVAILABLE',
        count: articles.length,
      },
    };
  } catch {
    return { articles: [], health: { source: feed.name, status: 'UNAVAILABLE', count: 0 } };
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchGNewsOptional(): Promise<{ articles: NewsArticle[]; health?: FeedHealth }> {
  if (!serverConfig.gnewsApiKey) {
    return { articles: [] };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const url = `https://gnews.io/api/v4/search?q=Pakistan+stock+OR+PSX+OR+IMF&lang=en&max=10&apikey=${encodeURIComponent(
      serverConfig.gnewsApiKey
    )}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      return { articles: [], health: { source: 'GNews', status: 'UNAVAILABLE', count: 0 } };
    }
    const json = (await res.json()) as {
      articles?: Array<{
        title?: string;
        description?: string;
        url?: string;
        publishedAt?: string;
        source?: { name?: string };
      }>;
    };
    const items = (json.articles || [])
      .filter((a) => a.title && a.url)
      .map((a) =>
        classifyArticle(
          stripHtml(a.title),
          stripHtml(a.description || ''),
          a.source?.name || 'GNews',
          'PSX',
          a.url!,
          a.publishedAt || new Date().toISOString()
        )
      );
    return {
      articles: items,
      health: { source: 'GNews', status: items.length > 0 ? 'OK' : 'UNAVAILABLE', count: items.length },
    };
  } catch {
    return { articles: [], health: { source: 'GNews', status: 'UNAVAILABLE', count: 0 } };
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchIntelligenceFeed(): Promise<{
  articles: NewsArticle[];
  feedStatus: FeedHealth[];
}> {
  const cached = newsCache.get('global_feed');
  if (cached) {
    return cached;
  }

  const [rssResults, gnewsResult] = await Promise.all([
    Promise.all(RSS_FEEDS.map((f) => fetchRssFeed(f))),
    fetchGNewsOptional(),
  ]);

  const queue = new ArticlePriorityQueue();
  const seenTitles = new Set<string>();
  const feedStatus: FeedHealth[] = [];

  for (const res of rssResults) {
    feedStatus.push(res.health);
    for (const art of res.articles) {
      const key = art.title.toLowerCase();
      if (!seenTitles.has(key)) {
        seenTitles.add(key);
        queue.push(art);
      }
    }
  }

  if (gnewsResult.health) {
    feedStatus.push(gnewsResult.health);
    for (const art of gnewsResult.articles) {
      const key = art.title.toLowerCase();
      if (!seenTitles.has(key)) {
        seenTitles.add(key);
        queue.push(art);
      }
    }
  }

  const articles = queue.drain(75);
  const payload = { articles, feedStatus };
  newsCache.set('global_feed', payload);
  return payload;
}
