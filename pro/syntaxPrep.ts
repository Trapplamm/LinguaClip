import { aiRouter } from '../utils/aiConfig';
import { batchLinesByWords } from '../utils/aiDrills';
import { withAiSlot } from '../utils/aiLimit';
import { readCacheText, writeCacheText } from '../utils/desktop';
import { makeSyntaxCache, mergeSyntaxLines, readSyntaxCache, type SyntaxLine } from '../utils/syntaxCache';
import { askSyntax } from './syntaxPrompts';

const writes = new Map<string, Promise<void>>();

function mergeBatch(recordId: string, texts: string[], patch: (SyntaxLine | null)[], signal: AbortSignal) {
  const next = (writes.get(recordId) ?? Promise.resolve()).then(async () => {
    if (signal.aborted) return null;
    const raw = await readCacheText(recordId, 'syntax');
    if (signal.aborted) return null;
    const merged = mergeSyntaxLines(readSyntaxCache(raw, texts), patch);
    const payload = JSON.stringify(makeSyntaxCache(texts, merged));
    if (payload !== raw) await writeCacheText(recordId, 'syntax', payload).catch(() => {});
    return merged;
  });
  const settled = next.then(() => {}, () => {});
  writes.set(recordId, settled);
  void settled.then(() => { if (writes.get(recordId) === settled) writes.delete(recordId); });
  return next;
}

export async function prepareSyntax(
  recordId: string, texts: string[], signal: AbortSignal, onLines: (lines: (SyntaxLine | null)[]) => void,
): Promise<void> {
  const cached = readSyntaxCache(await readCacheText(recordId, 'syntax'), texts);
  if (signal.aborted) return;
  let visible = cached;
  onLines(visible);
  if (!aiRouter('translate')) return;
  const missing = texts.flatMap((text, i) => text.trim() && !cached[i] ? [i] : []);
  const batches = batchLinesByWords(missing.map(i => texts[i]), 100, 10);
  await Promise.allSettled(batches.map(({ start, end }) => withAiSlot('cloze', async () => {
    if (signal.aborted) return;
    const indices = missing.slice(start, end);
    const results = await askSyntax(indices.map(i => texts[i]), signal);
    if (signal.aborted || !results.some(Boolean)) return;
    const patch: (SyntaxLine | null)[] = texts.map(() => null);
    indices.forEach((i, j) => { patch[i] = results[j]; });
    visible = mergeSyntaxLines(visible, patch);
    onLines(visible);
    const merged = await mergeBatch(recordId, texts, visible, signal);
    if (merged && !signal.aborted) {
      visible = mergeSyntaxLines(merged, visible);
      onLines(visible);
    }
  })));
}
