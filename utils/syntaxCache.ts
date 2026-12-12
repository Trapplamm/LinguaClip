import { lineHashesOf, srtOf } from './transCache';

export const SYNTAX_ROLES = ['subject', 'verb', 'prefix', 'object_acc', 'object_dat', 'prep_phrase', 'adverb', 'conjunction', 'clause', 'object', 'complement', 'particle', 'other'] as const;
export type SyntaxRole = typeof SYNTAX_ROLES[number];
const HIGHLIGHTS = ['verb', 'der', 'die', 'das', 'case'] as const;
export type SyntaxHighlight = typeof HIGHLIGHTS[number];
export type SyntaxChunk = {
  de: string;
  zh: string;
  role: SyntaxRole;
  note: string | null;
  tokens: { text: string; highlight?: SyntaxHighlight | null }[];
};
export type SyntaxLine = { fullZh: string; chunks: SyntaxChunk[]; language?: string };
export type SyntaxCacheFile = { v: 1; srt: string; lineHashes: string[]; lines: (SyntaxLine | null)[] };
export type SyntaxPalette = 'grammar' | 'sequence';

const grammar: Record<SyntaxRole, string> = {
  subject: 'sky', verb: 'orange', prefix: 'amber', object_acc: 'rose', object_dat: 'violet',
  prep_phrase: 'emerald', adverb: 'cyan', conjunction: 'lime', clause: 'indigo', object: 'rose', complement: 'violet', particle: 'amber', other: 'slate',
};
const sequence = ['sky', 'rose', 'emerald', 'amber', 'violet', 'cyan'];
export function syntaxTone(palette: SyntaxPalette, role: SyntaxRole, index: number): string {
  return palette === 'grammar' ? grammar[role] : sequence[index % sequence.length];
}

const object = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
const string = (v: unknown): string => typeof v === 'string' ? v.trim() : '';
// Punctuation may be attached to the neighboring chunk. Word boundaries must still match.
const words = (s: string) => s.match(/(?:[\p{L}\p{N}]\p{M}*)+(?:['’](?:\p{L}\p{M}*)+)?/gu) ?? [];
const wordKey = (s: string) => words(s.normalize('NFC').replace(/’/g, "'")).join(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(s) ? '' : '\0');
export type SyntaxUsage = { input: number; output: number; est: boolean };
export function estimateSyntaxRun(texts: readonly string[], cached: readonly (SyntaxLine | null)[], retrying = false) {
  const total = texts.filter(text => text.trim()).length;
  const missing = texts.filter((text, i) => text.trim() && !cached[i]);
  const wordCount = missing.reduce((n, text) => n + words(text).length, 0);
  const batches = Math.max(Math.ceil(missing.length / (retrying ? 4 : 8)), Math.ceil(wordCount / (retrying ? 40 : 80)));
  const input = 260 * batches + Math.ceil(missing.join(' ').length / 3.5);
  return {
    total, missing: missing.length,
    low: Math.floor((input + Math.max(80 * missing.length, 16 * wordCount)) / 100) * 100,
    high: Math.ceil((input + Math.max(130 * missing.length, 28 * wordCount)) / 100) * 100,
  };
}

export type SyntaxProgress = { done: number; total: number; failed: boolean; loading: boolean; usage?: SyntaxUsage };

export function parseSyntaxLine(value: unknown, source: string): SyntaxLine | null {
  const data = object(value);
  if (!data || !string(data.fullZh) || !Array.isArray(data.chunks) || !data.chunks.length) return null;
  const chunks: SyntaxChunk[] = [];
  for (const value of data.chunks) {
    const chunk = object(value);
    if (!chunk || !string(chunk.de) || !string(chunk.zh) || !SYNTAX_ROLES.includes(chunk.role as SyntaxRole)) return null;
    const tokens: SyntaxChunk['tokens'] = [];
    for (const value of Array.isArray(chunk.tokens) ? chunk.tokens : []) {
      const token = object(value);
      if (!token || !string(token.text)) return null;
      tokens.push({
        text: string(token.text),
        highlight: HIGHLIGHTS.includes(token.highlight as SyntaxHighlight) ? token.highlight as SyntaxHighlight : null,
      });
    }
    const de = string(chunk.de);
    if (tokens.length) {
      if (wordKey(tokens.map(t => t.text).join(' ')) !== wordKey(de)) return null;
    } else {
      const highlights = new Map<string, SyntaxHighlight>();
      for (const entry of Array.isArray(chunk.hi) ? chunk.hi : []) {
        if (Array.isArray(entry) && string(entry[0]) && HIGHLIGHTS.includes(entry[1])) {
          highlights.set(wordKey(entry[0]), entry[1]);
        }
      }
      for (const text of words(de)) tokens.push({ text, highlight: highlights.get(wordKey(text)) ?? (chunk.role === 'verb' ? 'verb' : null) });
    }
    chunks.push({ de, zh: string(chunk.zh), role: chunk.role as SyntaxRole, note: string(chunk.note) || null, tokens });
  }
  const rendered = chunks.map(c => c.de).join(' ');
  if (wordKey(rendered) !== wordKey(source)) return null;
  return { fullZh: string(data.fullZh), chunks, ...(typeof data.language === 'string' && /^[a-z]{2,3}$/.test(data.language) ? { language: data.language } : {}) };
}

// Scan balanced JSON objects, ignoring braces embedded in strings or surrounding prose.
function extractSyntaxRows(raw: string): unknown[] {
  for (let start = raw.indexOf('{'); start >= 0; start = raw.indexOf('{', start + 1)) {
    let depth = 0, quoted = false, escaped = false;
    for (let end = start; end < raw.length; end++) {
      const ch = raw[end];
      if (quoted) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') quoted = false;
      } else if (ch === '"') quoted = true;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) {
        try {
          const rows = object(JSON.parse(raw.slice(start, end + 1)))?.lines;
          if (Array.isArray(rows)) return rows;
        } catch { /* try the next object */ }
        break;
      }
    }
  }
  return [];
}

export function parseSyntaxResponse(raw: string, texts: readonly string[]): (SyntaxLine | null)[] {
  try {
    const rows = extractSyntaxRows(raw);
    // Each item carries its batch-local index. Missing or reordered items leave other rows usable.
    const indexed = new Map<number, unknown>();
    if (Array.isArray(rows)) {
      for (const row of rows) {
        const index = object(row)?.index;
        if (typeof index === 'number' && Number.isInteger(index)) indexed.set(index, indexed.has(index) ? null : row);
      }
    }
    return texts.map((text, i) => parseSyntaxLine(indexed.get(i), text));
  } catch {
    return texts.map(() => null);
  }
}

export function readSyntaxCache(raw: string | null, texts: readonly string[]): (SyntaxLine | null)[] {
  const empty = () => texts.map(() => null);
  if (!raw) return empty();
  try {
    const data = JSON.parse(raw) as SyntaxCacheFile;
    if (data?.v !== 1 || typeof data.srt !== 'string' || !Array.isArray(data.lines) ||
        !Array.isArray(data.lineHashes) || data.lineHashes.length !== data.lines.length) return empty();
    const hashes = lineHashesOf(texts);
    return texts.map((text, i) => hashes[i] === data.lineHashes[i] ? parseSyntaxLine(data.lines[i], text) : null);
  } catch {
    return empty();
  }
}

export function mergeSyntaxLines(base: readonly (SyntaxLine | null)[], patch: readonly (SyntaxLine | null)[]): (SyntaxLine | null)[] {
  return base.map((line, i) => line ?? patch[i] ?? null);
}

export function makeSyntaxCache(texts: readonly string[], lines: (SyntaxLine | null)[]): SyntaxCacheFile {
  return { v: 1, srt: srtOf(texts), lineHashes: lineHashesOf(texts), lines };
}

/** Match chunk spans to the native tokenizer's words, preserving its slot numbering. */
export function syntaxWordStyles(line: SyntaxLine, wordTokens: readonly string[]) {
  const key = (text: string) => words(text.normalize('NFC')).join('');
  if (key(line.chunks.map(chunk => chunk.de).join('')) !== key(wordTokens.join(''))) return [];
  let offset = 0;
  const spans = line.chunks.map((chunk, chunkIndex) => {
    const start = offset;
    offset += key(chunk.de).length;
    return { chunk, chunkIndex, start, end: offset };
  });
  let position = 0;
  return wordTokens.flatMap(word => {
    const start = position;
    position += key(word).length;
    const span = spans.find(item => start >= item.start && start < item.end);
    if (!span) return [];
    const highlight = span.chunk.tokens.find(token => key(token.text) === key(word))?.highlight
      ?? (span.chunk.role === 'verb' ? 'verb' as const : null);
    return [{ word, role: span.chunk.role, chunkIndex: span.chunkIndex, highlight }];
  });
}
