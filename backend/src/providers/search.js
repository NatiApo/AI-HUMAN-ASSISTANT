// Optional live web search with sources (Tavily). Only used when the user turns the Web switch on.
import { HttpError } from '../util.js';
export const searchConfigured = () => !!process.env.TAVILY_API_KEY;

export async function webSearch(query) {
  if (!searchConfigured()) throw new HttpError(400, 'Web search is not set up on this server (add TAVILY_API_KEY)');
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.TAVILY_API_KEY}` },
    body: JSON.stringify({ query: String(query).slice(0, 400), max_results: 5, search_depth: 'basic' }),
    signal: AbortSignal.timeout(20000)
  }).catch((e) => { throw new HttpError(502, 'Web search failed: ' + e.message); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(502, data?.detail?.error || data?.error || `Web search error (${res.status})`);
  return (data.results || []).slice(0, 5).map((r) => ({ title: String(r.title || r.url).slice(0, 160), url: r.url, snippet: String(r.content || '').slice(0, 700) }));
}
