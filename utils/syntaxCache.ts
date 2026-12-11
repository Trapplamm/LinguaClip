import { lineHashesOf, srtOf } from './transCache';

export const SYNTAX_ROLES = ['subject', 'verb', 'prefix', 'object_acc', 'object_dat', 'prep_phrase', 'adverb', 'conjunction', 'clause', 'other'] as const;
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
export type SyntaxLine = { fullZh: string; chunks: SyntaxChunk[] };
export type SyntaxCacheFile = { v: 1; srt: string; lineHashes: string[]; lines: (SyntaxLine | null)[] };
export type SyntaxPalette = 'grammar' | 'sequence';

const grammar: Record<SyntaxRole, string> = {
  subject: 'sky', verb: 'orange', prefix: 'amber', object_acc: 'rose', object_dat: 'violet',
  prep_phrase: 'emerald', adverb: 'cyan', conjunction: 'lime', clause: 'indigo', other: 'slate',
};
const sequence = ['sky', 'rose', 'emerald', 'amber', 'violet', 'cyan'];
export function syntaxTone(palette: SyntaxPalette, role: SyntaxRole, index: number): string {
  return palette === 'grammar' ? grammar[role] : sequence[index % sequence.length];
}

const object = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
const string = (v: unknown): string => typeof v === 'string' ? v.trim() : '';
// Compare the original spelling and punctuation. Only spacing may differ.
const compact = (s: string) => s.replace(/\s+/gu, '').normalize('NFC');
const normalized = (s: string) => s.trim().replace(/\s+/gu, ' ').normalize('NFC');
// Punctuation may be attached to the neighboring chunk. Word boundaries must still match.
const words = (s: string) => s.match(/(?:[\p{L}\p{N}]\p{M}*)+(?:['’](?:\p{L}\p{M}*)+)?/gu) ?? [];
const wordKey = (s: string) => words(s.normalize('NFC')).join('\0');

export function parseSyntaxLine(value: unknown, source: string): SyntaxLine | null {
  const data = object(value);
  if (!data || !string(data.fullZh) || !Array.isArray(data.chunks) || !data.chunks.length) return null;
  const chunks: SyntaxChunk[] = [];
  for (const value of data.chunks) {
    const chunk = object(value);
    if (!chunk || !string(chunk.de) || !string(chunk.zh) || !SYNTAX_ROLES.includes(chunk.role as SyntaxRole) || !Array.isArray(chunk.tokens)) return null;
    const tokens: SyntaxChunk['tokens'] = [];
    for (const value of chunk.tokens) {
      const token = object(value);
      if (!token || !string(token.text)) return null;
      tokens.push({
        text: string(token.text),
        highlight: HIGHLIGHTS.includes(token.highlight as SyntaxHighlight) ? token.highlight as SyntaxHighlight : null,
      });
    }
    const de = string(chunk.de);
    if (wordKey(tokens.map(t => t.text).join(' ')) !== wordKey(de)) return null;
    chunks.push({ de, zh: string(chunk.zh), role: chunk.role as SyntaxRole, note: string(chunk.note) || null, tokens });
  }
  const rendered = chunks.map(c => c.de).join(' ');
  if (compact(rendered) !== compact(source) || wordKey(rendered) !== wordKey(source)) return null;
  return { fullZh: string(data.fullZh), chunks };
}

export function parseSyntaxResponse(raw: string, texts: readonly string[]): (SyntaxLine | null)[] {
  try {
    const body = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    const rows = object(JSON.parse(body))?.lines;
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
  const result = line.chunks.flatMap((chunk, chunkIndex) => {
    const highlights = chunk.tokens.flatMap(token => words(token.text).map(() => token.highlight));
    return words(chunk.de).map((word, i) => ({ word, role: chunk.role, chunkIndex, highlight: highlights[i] }));
  });
  return result.length === wordTokens.length && result.every((entry, i) => normalized(entry.word) === normalized(wordTokens[i])) ? result : [];
}
