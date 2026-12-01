// A small, safe markdown renderer (no HTML is ever injected).
import { Fragment } from 'react';

function inline(text, k = 'i') {
  const out = []; const re = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\[\d+\])/g;
  let last = 0; let m; let n = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const s = m[0]; const key = `${k}${n++}`;
    if (s.startsWith('**')) out.push(<strong key={key}>{s.slice(2, -2)}</strong>);
    else if (s.startsWith('`')) out.push(<code key={key}>{s.slice(1, -1)}</code>);
    else if (s.startsWith('[') && s.includes('](')) { const [, label, url] = /\[([^\]]+)\]\(([^)]+)\)/.exec(s); out.push(<a key={key} href={url} target="_blank" rel="noopener noreferrer">{label}</a>); }
    else if (/^\[\d+\]$/.test(s)) out.push(<sup key={key} className="cite">{s.slice(1, -1)}</sup>);
    else out.push(<em key={key}>{s.slice(1, -1)}</em>);
    last = m.index + s.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export default function Markdown({ text }) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const blocks = []; let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (/^```/.test(l)) { const code = []; i++; while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]); i++; blocks.push(<pre key={blocks.length}><code>{code.join('\n')}</code></pre>); continue; }
    const hd = /^(#{1,3})\s+(.*)$/.exec(l);
    if (hd) { const Tag = `h${hd[1].length + 2}`; blocks.push(<Tag key={blocks.length}>{inline(hd[2])}</Tag>); i++; continue; }
    if (/^\s*[-*•]\s+/.test(l)) { const it = []; while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) it.push(lines[i++].replace(/^\s*[-*•]\s+/, '')); blocks.push(<ul key={blocks.length}>{it.map((x, j) => <li key={j}>{inline(x, 'l' + j)}</li>)}</ul>); continue; }
    if (/^\s*\d+[.)]\s+/.test(l)) { const it = []; while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) it.push(lines[i++].replace(/^\s*\d+[.)]\s+/, '')); blocks.push(<ol key={blocks.length}>{it.map((x, j) => <li key={j}>{inline(x, 'o' + j)}</li>)}</ol>); continue; }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const rows = []; while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { if (!/^\s*\|[\s:|-]+\|\s*$/.test(lines[i])) rows.push(lines[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())); i++; }
      blocks.push(<div className="tablewrap" key={blocks.length}><table><thead><tr>{rows[0].map((c, j) => <th key={j}>{inline(c)}</th>)}</tr></thead><tbody>{rows.slice(1).map((r, a) => <tr key={a}>{r.map((c, j) => <td key={j}>{inline(c)}</td>)}</tr>)}</tbody></table></div>); continue;
    }
    const para = [l]; i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|```|\s*\|.*\||\s*[-*•]\s|\s*\d+[.)]\s)/.test(lines[i])) para.push(lines[i++]);
    blocks.push(<p key={blocks.length}>{para.map((x, j) => <Fragment key={j}>{j > 0 && <br />}{inline(x, 'p' + j)}</Fragment>)}</p>);
  }
  return <div className="md">{blocks}</div>;
}
