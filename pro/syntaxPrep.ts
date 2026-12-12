import { aiRouter } from '../utils/aiConfig';
import { batchLinesByWords } from '../utils/aiDrills';
import { withAiSlot } from '../utils/aiLimit';
import { readCacheText, writeCacheText } from '../utils/desktop';
import { makeSyntaxCache, mergeSyntaxLines, readSyntaxCache, type SyntaxLine, type SyntaxProgress, type SyntaxUsage } from '../utils/syntaxCache';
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
  recordId: string, texts: string[], signal: AbortSignal, onLines: (lines: (SyntaxLine | null)[], progress: SyntaxProgress) => void,
  retrying = false, language?: string | null,
): Promise<void> {
  const cached = readSyntaxCache(await readCacheText(recordId, 'syntax'), texts);
  if (signal.aborted) return;
  let visible = cached;
  let usage: SyntaxUsage | undefined;
  const total = texts.filter(text => text.trim()).length;
  const publish = (loading: boolean) => {
    if (signal.aborted) return;
    const done = visible.filter(Boolean).length;
    onLines(visible, { done, total, loading, failed: !loading && done < total, usage });
  };
  const missing = texts.flatMap((text, i) => text.trim() && !cached[i] ? [i] : []);
  const canGenerate = missing.length > 0 && !!aiRouter('translate');
  publish(canGenerate);
  if (!canGenerate) return;
  const waiting = missing.map(i => texts[i]);
  const batches = retrying ? batchLinesByWords(waiting, 40, 4) : batchLinesByWords(waiting, 80, 8);
  await Promise.allSettled(batches.map(({ start, end }) => withAiSlot('syntax', async () => {
    if (signal.aborted) return;
    const indices = missing.slice(start, end);
    const { lines: results, usage: batchUsage } = await askSyntax(indices.map(i => texts[i]), signal, language);
    if (signal.aborted) return;
    usage = { input: (usage?.input ?? 0) + batchUsage.input, output: (usage?.output ?? 0) + batchUsage.output, est: !!usage?.est || batchUsage.est };
    if (!results.some(Boolean)) { publish(true); return; }
    const patch: (SyntaxLine | null)[] = texts.map(() => null);
    indices.forEach((i, j) => { patch[i] = results[j]; });
    visible = mergeSyntaxLines(visible, patch);
    publish(true);
    const merged = await mergeBatch(recordId, texts, visible, signal);
    if (merged && !signal.aborted) {
      visible = mergeSyntaxLines(merged, visible);
      publish(true);
    }
  })));
  publish(false);
}
