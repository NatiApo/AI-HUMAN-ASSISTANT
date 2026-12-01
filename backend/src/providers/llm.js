import { HttpError } from '../util.js';

const name = () => (process.env.LLM_PROVIDER || 'anthropic').toLowerCase();
export const providerName = name;
export function llmConfigured() {
  const p = name();
  if (p === 'anthropic') return !!process.env.ANTHROPIC_API_KEY;
  if (p === 'groq') return !!process.env.GROQ_API_KEY;
  return p === 'mock';
}

async function* sseData(res) {
  const dec = new TextDecoder();
  let buf = '';
  for await (const chunk of res.body) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, '');
      buf = buf.slice(i + 1);
      if (line.startsWith('data:')) yield line.slice(5).trim();
    }
  }
}
const withTimeout = (signal) => (signal ? AbortSignal.any([signal, AbortSignal.timeout(180000)]) : AbortSignal.timeout(180000));

async function post(url, headers, body, signal) {
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: withTimeout(signal) });
  } catch (e) {
    if (e.name === 'AbortError' || e.name === 'TimeoutError') throw e;
    throw new HttpError(502, 'Could not reach the AI service: ' + (e.cause?.code || e.message));
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new HttpError(res.status === 401 || res.status === 403 ? 503 : 502,
      (data?.error?.message || `AI service error (${res.status})`) + (res.status === 401 ? ' - check the API key' : ''));
  }
  return res;
}

const anthropic = {
  headers() {
    if (!process.env.ANTHROPIC_API_KEY) throw new HttpError(503, 'The AI is not configured yet: set ANTHROPIC_API_KEY on the server');
    return { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' };
  },
  body({ system, messages, maxTokens }, stream) {
    return { model: process.env.LLM_MODEL || 'claude-sonnet-4-6', max_tokens: maxTokens || 1500, system, messages, stream };
  },
  async complete(args) {
    const res = await post('https://api.anthropic.com/v1/messages', this.headers(), this.body(args, false), args.signal);
    const data = await res.json();
    return (data.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
  },
  async stream(args, onDelta) {
    const res = await post('https://api.anthropic.com/v1/messages', this.headers(), this.body(args, true), args.signal);
    let all = '';
    for await (const d of sseData(res)) {
      let ev; try { ev = JSON.parse(d); } catch { continue; }
      if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') { all += ev.delta.text; onDelta(ev.delta.text); }
      else if (ev.type === 'error') throw new HttpError(502, ev.error?.message || 'AI stream error');
    }
    return all;
  }
};

const groq = {
  headers() {
    if (!process.env.GROQ_API_KEY) throw new HttpError(503, 'The AI is not configured yet: set GROQ_API_KEY on the server');
    return { authorization: `Bearer ${process.env.GROQ_API_KEY}` };
  },
  body({ system, messages, maxTokens }, stream) {
    return { model: process.env.LLM_MODEL || 'openai/gpt-oss-120b', messages: [{ role: 'system', content: system }, ...messages], max_completion_tokens: maxTokens || 1500, temperature: 0.7, stream };
  },
  async complete(args) {
    const res = await post('https://api.groq.com/openai/v1/chat/completions', this.headers(), this.body(args, false), args.signal);
    const data = await res.json();
    const reply = data?.choices?.[0]?.message?.content;
    if (!reply) throw new HttpError(502, 'The AI returned an empty answer');
    return reply;
  },
  async stream(args, onDelta) {
    const res = await post('https://api.groq.com/openai/v1/chat/completions', this.headers(), this.body(args, true), args.signal);
    let all = '';
    for await (const d of sseData(res)) {
      if (d === '[DONE]') break;
      let ev; try { ev = JSON.parse(d); } catch { continue; }
      const t = ev?.choices?.[0]?.delta?.content;
      if (t) { all += t; onDelta(t); }
    }
    return all;
  }
};

let mock = null;
async function pick() {
  const p = name();
  if (p === 'anthropic') return anthropic;
  if (p === 'groq') return groq;
  if (p === 'mock') return (mock ??= (await import('./mock.js')).default);   // used by automated tests only
  throw new HttpError(500, `Unknown LLM_PROVIDER "${p}" (use anthropic or groq)`);
}

export async function complete(args) { return (await pick()).complete(args); }
export async function stream(args, onDelta) { return (await pick()).stream(args, onDelta); }
