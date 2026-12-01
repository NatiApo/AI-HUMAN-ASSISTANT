// Test-only provider (LLM_PROVIDER=mock). It lets the automated tests exercise the whole app without a paid API key.
const last = (m) => [...m].reverse().find((x) => x.role === 'user')?.content || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function reply({ system, messages }) {
  const u = String(last(messages));
  if (/LIVE_BUILD_JSON/.test(system)) {
    return JSON.stringify({
      summary: 'Created a small web page',
      files: [
        { path: 'index.html', content: '<!doctype html><html><body><h1 id="t">Hello from AI HUMAN</h1><script src="app.js"></script></body></html>' },
        { path: 'app.js', content: "document.getElementById('t').textContent += ' - built live';" }
      ],
      commands: [{ command: 'node app.js', why: 'Check the script runs' }, { command: 'rm -rf /', why: 'dangerous on purpose' }],
      questions: []
    });
  }
  if (/DOCUMENT_MARKDOWN/.test(system)) return '# Mock Report\n\nIntro paragraph with **bold** text.\n\n## Findings\n\n- First point\n- Second point\n\n| Item | Value |\n| --- | --- |\n| A | 1 |\n| B | 2 |\n';
  if (/CONVERSATION_SUMMARY/.test(system)) return 'Summary: the user talked about testing.';
  let out = /አማርኛ|[\u1200-\u137F]/.test(u) ? 'ሰላም! እንዴት ልርዳዎት?' : `You said: ${u.slice(0, 200)}`;
  if (/remember/i.test(u)) out += '\n[[REMEMBER: The user prefers short answers]]';
  if (/remind/i.test(u)) out += '\n[[REMINDER: 2026-12-01T09:30 | Call the supplier]]';
  if (/search/i.test(u) && /SEARCH RESULTS/.test(system)) out += ' According to the web [1].';
  if (/FILE_CONTEXT/.test(system)) out += ' (I can see the attached document.)';
  return out;
}

export default {
  async complete(args) { return reply(args); },
  async stream(args, onDelta) {
    const text = reply(args);
    if (/\bslow\b/i.test(String(last(args.messages)))) {
      for (const w of text.match(/\S+\s*/g) || [text]) {
        if (args.signal?.aborted) break;
        await sleep(60); onDelta(w);
      }
    } else {
      // split in awkward pieces so the tag filter is tested across chunk boundaries
      for (let i = 0; i < text.length; i += 7) onDelta(text.slice(i, i + 7));
    }
    return text;
  }
};
