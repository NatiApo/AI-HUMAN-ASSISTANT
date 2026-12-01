// The assistant may end a reply with [[REMEMBER: ...]] or [[REMINDER: when | what]].
// These are only SUGGESTIONS shown to the user, who must approve them. They are never shown as text and never saved automatically.
import { looksSecret } from './util.js';

const KNOWN = ['[[REMEMBER:', '[[REMINDER:'];

/** Hides tags from streamed text, even when a tag is split across chunks. */
export function makeTagFilter(emit) {
  let hold = '';
  return {
    push(chunk) {
      hold += chunk;
      for (;;) {
        const i = hold.indexOf('[');
        if (i < 0) { emit(hold); hold = ''; return; }
        if (i > 0) { emit(hold.slice(0, i)); hold = hold.slice(i); }
        if (hold.length < 2) return;
        if (hold[1] !== '[') { emit('['); hold = hold.slice(1); continue; }
        if (KNOWN.some((k) => hold.startsWith(k))) {
          const end = hold.indexOf(']]');
          if (end < 0) return;
          hold = hold.slice(end + 2);
          continue;
        }
        if (KNOWN.some((k) => k.startsWith(hold))) return;
        emit('['); hold = hold.slice(1);
      }
    },
    end() {
      if (hold && !KNOWN.some((k) => k.startsWith(hold) || hold.startsWith(k))) emit(hold);
      hold = '';
    }
  };
}

/** tzOffsetMin is the browser's Date.getTimezoneOffset() (UTC minus local, in minutes). */
export function extractTags(raw, tzOffsetMin = 0) {
  let memory = null; let reminder = null;
  const text = String(raw).replace(/\[\[(REMEMBER|REMINDER):\s*([\s\S]*?)\]\]/g, (_m, kind, body) => {
    body = body.trim();
    if (kind === 'REMEMBER' && !memory && body && !looksSecret(body)) memory = body.slice(0, 300);
    if (kind === 'REMINDER' && !reminder) {
      const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})\s*\|\s*(.+)$/.exec(body);
      if (m) {
        const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) + Number(tzOffsetMin || 0) * 60000;
        if (Number.isFinite(utc)) reminder = { title: m[6].trim().slice(0, 200), dueAt: new Date(utc).toISOString() };
      }
    }
    return '';
  }).replace(/\s+$/, '');
  return { text, memory, reminder };
}
