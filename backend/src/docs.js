// Reading uploaded documents and building downloadable ones (DOCX, PDF, XLSX, PPTX, CSV, TXT, MD).
import JSZip from 'jszip';
import { HttpError } from './util.js';

export const MAX_TEXT = 200000;
const TEXT_EXT = new Set(['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'xml', 'yaml', 'yml', 'log', 'ini', 'sql', 'js', 'jsx', 'mjs', 'ts', 'tsx', 'py', 'java', 'c', 'h', 'cpp', 'cs', 'php', 'rb', 'go', 'rs', 'sh', 'ps1', 'bat', 'css', 'html', 'htm', 'vue', 'svelte', 'toml']);
const ext = (name) => String(name).toLowerCase().split('.').pop();
const decodeEntities = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');

let pdfjs;
export async function pdfSupported() {
  try { pdfjs ??= await import('pdfjs-dist/legacy/build/pdf.min.mjs'); return true; } catch {
    try { pdfjs ??= await import('pdfjs-dist'); return true; } catch { return false; }
  }
}

async function readPdf(buf) {
  if (!(await pdfSupported())) throw new HttpError(415, 'PDF reading is not available on this server (needs Node 22.13 or newer)');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), useSystemFonts: false, isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise;
  const out = [];
  for (let p = 1; p <= Math.min(doc.numPages, 300); p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    let line = '';
    for (const it of tc.items) { line += it.str; line += it.hasEOL ? '\n' : ' '; }
    out.push(`--- page ${p} ---\n${line.replace(/[ \t]+\n/g, '\n').trim()}`);
    if (out.join('\n').length > MAX_TEXT) break;
  }
  return out.join('\n\n');
}

async function readDocx(buf) {
  const zip = await JSZip.loadAsync(buf);
  const f = zip.file('word/document.xml');
  if (!f) throw new HttpError(415, 'This does not look like a Word (.docx) file');
  const xml = await f.async('string');
  return decodeEntities(xml.replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')).replace(/\n{3,}/g, '\n\n').trim();
}

async function readXlsx(buf) {
  const zip = await JSZip.loadAsync(buf);
  const wb = zip.file('xl/workbook.xml');
  if (!wb) throw new HttpError(415, 'This does not look like an Excel (.xlsx) file');
  const shared = [];
  const ss = zip.file('xl/sharedStrings.xml');
  if (ss) for (const m of (await ss.async('string')).matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(decodeEntities([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join('')));
  const names = [...(await wb.async('string')).matchAll(/<sheet [^>]*name="([^"]*)"/g)].map((m) => decodeEntities(m[1]));
  const out = [];
  for (let i = 1; zip.file(`xl/worksheets/sheet${i}.xml`); i++) {
    const xml = await zip.file(`xl/worksheets/sheet${i}.xml`).async('string');
    const rows = [];
    for (const r of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells = [];
      for (const c of r[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const col = /r="([A-Z]+)\d+"/.exec(c[1])?.[1] || 'A';
        const idx = [...col].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        const t = /t="(\w+)"/.exec(c[1])?.[1];
        const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] || '')?.[1];
        const is = /<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/.exec(c[2] || '')?.[1];
        cells[idx] = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? decodeEntities(is ?? '') : decodeEntities(v ?? '');
      }
      rows.push(Array.from(cells, (x) => x ?? '').join('\t'));
      if (rows.length >= 2000) break;
    }
    out.push(`## Sheet: ${names[i - 1] || i}\n${rows.join('\n')}`);
  }
  return out.join('\n\n');
}

async function readPptx(buf) {
  const zip = await JSZip.loadAsync(buf);
  const slides = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => parseInt(a.match(/\d+/)[0]) - parseInt(b.match(/\d+/)[0]));
  if (!slides.length) throw new HttpError(415, 'This does not look like a PowerPoint (.pptx) file');
  const out = [];
  for (const [i, n] of slides.entries()) {
    const xml = await zip.file(n).async('string');
    out.push(`--- slide ${i + 1} ---\n` + [...xml.matchAll(/<a:p>([\s\S]*?)<\/a:p>/g)].map((p) => decodeEntities([...p[1].matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((x) => x[1]).join(''))).filter(Boolean).join('\n'));
  }
  return out.join('\n\n');
}

export async function extractText(buf, filename) {
  const e = ext(filename);
  let text;
  if (TEXT_EXT.has(e)) {
    text = buf.toString('utf8').replace(/^\uFEFF/, '');
    if (e === 'html' || e === 'htm') text = decodeEntities(text.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, ' ')).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n');
  } else if (e === 'docx') text = await readDocx(buf);
  else if (e === 'xlsx') text = await readXlsx(buf);
  else if (e === 'pptx') text = await readPptx(buf);
  else if (e === 'pdf') text = await readPdf(buf);
  else if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(e)) throw new HttpError(415, 'Images cannot be read yet. Upload text, PDF, Word, Excel or PowerPoint files');
  else throw new HttpError(415, `.${e} files are not supported. Use PDF, DOCX, XLSX, PPTX, TXT, CSV, MD, JSON or source code`);
  text = text.replace(/\u0000/g, '');
  if (!text.trim()) throw new HttpError(422, 'No readable text was found in this file (a scanned PDF needs OCR, which is not included)');
  return text.length > MAX_TEXT ? text.slice(0, MAX_TEXT) + '\n[...truncated]' : text;
}

/* ---------------- building documents from markdown ---------------- */

export function inline(text) {
  const runs = [];
  const re = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g;
  let last = 0; let m;
  while ((m = re.exec(text))) {
    if (m.index > last) runs.push({ text: text.slice(last, m.index) });
    const s = m[0];
    if (s.startsWith('**')) runs.push({ text: s.slice(2, -2), bold: true });
    else if (s.startsWith('`')) runs.push({ text: s.slice(1, -1), code: true });
    else runs.push({ text: s.slice(1, -1), italic: true });
    last = m.index + s.length;
  }
  if (last < text.length) runs.push({ text: text.slice(last) });
  return runs.length ? runs : [{ text: '' }];
}
const plain = (t) => inline(t).map((r) => r.text).join('');

export function parseMarkdown(md) {
  const lines = String(md).replace(/\r/g, '').split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (/^```/.test(l)) { const code = []; i++; while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]); i++; blocks.push({ t: 'code', text: code.join('\n') }); continue; }
    const h = /^(#{1,3})\s+(.*)$/.exec(l);
    if (h) { blocks.push({ t: 'h', level: h[1].length, text: h[2].trim() }); i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        if (!/^\s*\|[\s:|-]+\|\s*$/.test(lines[i])) rows.push(lines[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
        i++;
      }
      blocks.push({ t: 'table', rows }); continue;
    }
    if (/^\s*[-*•]\s+/.test(l)) { const items = []; while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*•]\s+/, '')); blocks.push({ t: 'ul', items }); continue; }
    if (/^\s*\d+[.)]\s+/.test(l)) { const items = []; while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+[.)]\s+/, '')); blocks.push({ t: 'ol', items }); continue; }
    const para = [l.trim()]; i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|```|\s*\|.*\||\s*[-*•]\s|\s*\d+[.)]\s)/.test(lines[i])) para.push(lines[i++].trim());
    blocks.push({ t: 'p', text: para.join(' ') });
  }
  return blocks;
}

const MIME = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv; charset=utf-8', txt: 'text/plain; charset=utf-8', md: 'text/markdown; charset=utf-8'
};
export const FORMATS = Object.keys(MIME);

async function buildDocx(title, blocks) {
  const d = await import('docx');
  const runs = (text) => inline(text).map((r) => new d.TextRun({ text: r.text, bold: r.bold, italics: r.italic, font: r.code ? 'Consolas' : undefined }));
  const H = [d.HeadingLevel.HEADING_1, d.HeadingLevel.HEADING_2, d.HeadingLevel.HEADING_3];
  const kids = [new d.Paragraph({ heading: d.HeadingLevel.TITLE, children: [new d.TextRun({ text: title, bold: true })] })];
  for (const b of blocks) {
    if (b.t === 'h') kids.push(new d.Paragraph({ heading: H[b.level - 1], children: runs(b.text) }));
    else if (b.t === 'p') kids.push(new d.Paragraph({ children: runs(b.text), spacing: { after: 120 } }));
    else if (b.t === 'ul') b.items.forEach((x) => kids.push(new d.Paragraph({ children: runs(x), bullet: { level: 0 } })));
    else if (b.t === 'ol') b.items.forEach((x, n) => kids.push(new d.Paragraph({ children: [new d.TextRun(`${n + 1}. `), ...runs(x)], indent: { left: 360 } })));
    else if (b.t === 'code') b.text.split('\n').forEach((x) => kids.push(new d.Paragraph({ children: [new d.TextRun({ text: x || ' ', font: 'Consolas', size: 20 })] })));
    else if (b.t === 'table') {
      kids.push(new d.Table({
        width: { size: 100, type: d.WidthType.PERCENTAGE },
        rows: b.rows.map((row, ri) => new d.TableRow({ tableHeader: ri === 0, children: row.map((c) => new d.TableCell({ children: [new d.Paragraph({ children: inline(c).map((r) => new d.TextRun({ text: r.text, bold: ri === 0 || r.bold })) })] })) }))
      }));
      kids.push(new d.Paragraph({ text: '' }));
    }
  }
  return Buffer.from(await d.Packer.toBuffer(new d.Document({ creator: 'AI HUMAN', title, sections: [{ children: kids }] })));
}

async function buildPdf(title, blocks) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);
  const set = new Set(font.getCharacterSet());
  let lost = false;
  const safe = (s) => [...s].map((ch) => { if (set.has(ch.codePointAt(0)) || ch === '\t') return ch === '\t' ? '    ' : ch; lost = true; return '?'; }).join('');
  const W = 595.28; const H = 841.89; const M = 54;
  let page = pdf.addPage([W, H]); let y = H - M;
  const need = (h) => { if (y - h < M) { page = pdf.addPage([W, H]); y = H - M; } };
  const para = (text, f, size, indent = 0, gap = 4, color = rgb(0.1, 0.1, 0.12)) => {
    const words = safe(text).split(/\s+/); let line = '';
    const flush = () => { need(size * 1.35); page.drawText(line, { x: M + indent, y: y - size, size, font: f, color }); y -= size * 1.35; line = ''; };
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (f.widthOfTextAtSize(t, size) > W - 2 * M - indent && line) { flush(); line = w; } else line = t;
    }
    if (line) flush();
    y -= gap;
  };
  para(title, bold, 22, 0, 10);
  for (const b of blocks) {
    if (b.t === 'h') para(plain(b.text), bold, b.level === 1 ? 17 : b.level === 2 ? 14 : 12, 0, 6);
    else if (b.t === 'p') para(plain(b.text), font, 11, 0, 6);
    else if (b.t === 'ul') b.items.forEach((x) => para('•  ' + plain(x), font, 11, 12, 2));
    else if (b.t === 'ol') b.items.forEach((x, n) => para(`${n + 1}.  ` + plain(x), font, 11, 12, 2));
    else if (b.t === 'code') b.text.split('\n').forEach((x) => para(x || ' ', mono, 9.5, 8, 0));
    else if (b.t === 'table') b.rows.forEach((r, ri) => para(r.map(plain).join('   |   '), ri === 0 ? bold : font, 10.5, 0, 2));
  }
  const bytes = Buffer.from(await pdf.save());
  return { buffer: bytes, warning: lost ? 'This PDF supports Latin letters only; other scripts (for example Amharic) were replaced with "?". Use Word (DOCX) for those.' : null };
}

const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = (i) => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };

function tablesFrom(blocks, md) {
  const tables = blocks.filter((b) => b.t === 'table').map((b) => b.rows);
  if (tables.length) return tables;
  const lines = String(md).split('\n').filter((l) => l.trim() && !/^#/.test(l));
  const delim = lines.some((l) => l.includes('\t')) ? '\t' : lines.some((l) => l.includes(',')) ? ',' : null;
  if (delim) return [lines.map((l) => l.split(delim).map((c) => c.trim().replace(/^"|"$/g, '')))];
  return [blocks.flatMap((b) => (b.t === 'ul' || b.t === 'ol' ? b.items : b.text ? [b.text] : [])).map((x) => [plain(x)])];
}

async function buildXlsx(title, blocks, md) {
  const tables = tablesFrom(blocks, md);
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${tables.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`);
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${tables.map((_, i) => `<sheet name="${xmlEsc(i === 0 ? (title || 'Sheet1').slice(0, 28) : 'Sheet' + (i + 1))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${tables.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${tables.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  zip.file('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>');
  tables.forEach((rows, ti) => {
    const width = Math.max(...rows.map((r) => r.length), 1);
    const cols = Array.from({ length: width }, (_, c) => `<col min="${c + 1}" max="${c + 1}" width="${Math.min(60, Math.max(10, ...rows.map((r) => String(r[c] ?? '').length + 2)))}" customWidth="1"/>`).join('');
    const body = rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, c) => {
      const ref = colName(c) + (ri + 1); const s = ri === 0 ? ' s="1"' : '';
      return /^-?\d+(\.\d+)?$/.test(v) && ri > 0 ? `<c r="${ref}"${s}><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${xmlEsc(plain(String(v)))}</t></is></c>`;
    }).join('')}</row>`).join('');
    zip.file(`xl/worksheets/sheet${ti + 1}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${cols}</cols><sheetData>${body}</sheetData></worksheet>`);
  });
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

async function buildPptx(title, blocks) {
  const mod = await import('pptxgenjs');
  const PptxGenJS = mod.default || mod;
  const pres = new PptxGenJS();
  pres.title = title; pres.author = 'AI HUMAN';
  const navy = '0B1020'; const accent = '4F8CFF';
  const t = pres.addSlide(); t.background = { color: navy };
  t.addText(title, { x: 0.7, y: 2.2, w: 8.6, h: 1.4, fontSize: 38, bold: true, color: 'FFFFFF', fontFace: 'Calibri' });
  t.addShape(pres.ShapeType.rect, { x: 0.7, y: 3.7, w: 1.6, h: 0.08, fill: { color: accent } });
  const slides = []; let cur = null;
  for (const b of blocks) {
    if (b.t === 'h' && b.level <= 2) { cur = { title: plain(b.text), bullets: [], table: null }; slides.push(cur); continue; }
    if (!cur) { cur = { title: 'Overview', bullets: [], table: null }; slides.push(cur); }
    if (b.t === 'ul' || b.t === 'ol') cur.bullets.push(...b.items.map(plain));
    else if (b.t === 'p' || b.t === 'h') cur.bullets.push(plain(b.text));
    else if (b.t === 'table') cur.table = b.rows;
    else if (b.t === 'code') cur.bullets.push(b.text.slice(0, 200));
  }
  for (const s of slides) {
    const sl = pres.addSlide();
    sl.addText(s.title, { x: 0.6, y: 0.35, w: 8.8, h: 0.8, fontSize: 28, bold: true, color: navy, fontFace: 'Calibri' });
    sl.addShape(pres.ShapeType.rect, { x: 0.6, y: 1.15, w: 1.2, h: 0.06, fill: { color: accent } });
    if (s.table) sl.addTable(s.table.map((r, ri) => r.map((c) => ({ text: plain(c), options: { bold: ri === 0, fill: ri === 0 ? { color: 'E8EEFF' } : undefined } }))), { x: 0.6, y: 1.5, w: 8.8, fontSize: 14, border: { type: 'solid', color: 'C9D3EA', pt: 0.75 } });
    else sl.addText(s.bullets.length ? s.bullets.map((x) => ({ text: x, options: { bullet: true, breakLine: true } })) : [{ text: ' ' }], { x: 0.7, y: 1.5, w: 8.6, h: 3.6, fontSize: 20, color: '222222', valign: 'top', fontFace: 'Calibri', paraSpaceAfter: 8 });
  }
  return Buffer.from(await pres.write({ outputType: 'nodebuffer' }));
}

const stripMd = (md) => md.replace(/```[\s\S]*?```/g, (m) => m.replace(/```\w*\n?/g, '')).replace(/^#{1,6}\s+/gm, '').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*\n]+)\*/g, '$1').replace(/`([^`]+)`/g, '$1');
const csvCell = (v) => (/[",\n;]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

export async function buildDocument(kind, title, markdown) {
  if (!FORMATS.includes(kind)) throw new HttpError(400, `Format must be one of: ${FORMATS.join(', ')}`);
  title = String(title || 'Document').trim().slice(0, 120) || 'Document';
  const md = String(markdown || '').slice(0, 200000);
  if (!md.trim()) throw new HttpError(400, 'There is no content to put in the document');
  const blocks = parseMarkdown(md);
  let buffer; let warning = null;
  if (kind === 'docx') buffer = await buildDocx(title, blocks);
  else if (kind === 'pdf') ({ buffer, warning } = await buildPdf(title, blocks));
  else if (kind === 'xlsx') buffer = await buildXlsx(title, blocks, md);
  else if (kind === 'pptx') buffer = await buildPptx(title, blocks);
  else if (kind === 'csv') buffer = Buffer.from('\uFEFF' + tablesFrom(blocks, md)[0].map((r) => r.map((c) => csvCell(plain(c))).join(',')).join('\r\n'), 'utf8');
  else if (kind === 'md') buffer = Buffer.from(md, 'utf8');
  else buffer = Buffer.from(stripMd(md), 'utf8');
  const safeName = title.replace(/[^\p{L}\p{N}._ -]+/gu, '').trim().replace(/\s+/g, '-').slice(0, 80) || 'document';
  return { buffer, mime: MIME[kind], filename: `${safeName}.${kind}`, warning };
}
