import { useEffect, useState } from 'react';
import { readCacheText } from '../utils/desktop';
import { getSyntaxPalette, setSyntaxPalette } from '../utils/storage';
import { readSyntaxCache, type SyntaxLine, type SyntaxPalette, type SyntaxProgress, type SyntaxUsage } from '../utils/syntaxCache';

type PrepareSyntax = (id: string, texts: string[], signal: AbortSignal, update: (lines: (SyntaxLine | null)[], progress: SyntaxProgress) => void, retrying?: boolean) => Promise<void>;

export function useSyntax(prepareSyntax: PrepareSyntax, recordId: string | undefined, texts: string[], available: boolean, showCached = false) {
  const [attempt, retry] = useState(0);
  const [requestedFor, setRequestedFor] = useState<string>();
  const [result, setResult] = useState<{ recordId: string; texts: string[]; lines: (SyntaxLine | null)[]; progress?: SyntaxProgress; attempt: number; priorUsage?: SyntaxUsage }>();
  const [palette, setPaletteState] = useState(getSyntaxPalette);
  const enabled = available && !!recordId && requestedFor === recordId;
  const readOnly = !enabled && showCached;
  useEffect(() => {
    if ((!enabled && !readOnly) || !recordId) return;
    const controller = new AbortController();
    const update = (lines: (SyntaxLine | null)[], progress?: SyntaxProgress) => {
      if (controller.signal.aborted) return;
      setResult(previous => {
        const sameSource = previous?.recordId === recordId && previous.texts === texts;
        const priorUsage = sameSource ? (previous.attempt === attempt ? previous.priorUsage : previous.progress?.usage) : undefined;
        const usage = progress?.usage;
        return { recordId, texts, lines, attempt, priorUsage, progress: progress && {
          ...progress, usage: priorUsage && usage ? {
            input: priorUsage.input + usage.input, output: priorUsage.output + usage.output, est: priorUsage.est || usage.est,
          } : priorUsage ?? usage,
        } };
      });
    };
    if (enabled) void prepareSyntax(recordId, texts, controller.signal, update, attempt > 0).catch(() => update([], { done: 0, total: texts.length, failed: true, loading: false }));
    else void readCacheText(recordId, 'syntax').then(raw => update(readSyntaxCache(raw, texts)));
    return () => controller.abort();
  }, [prepareSyntax, enabled, recordId, texts, readOnly, attempt]);
  const current = result?.recordId === recordId && result?.texts === texts ? result : undefined;
  return {
    enabled,
    progress: enabled ? (current?.attempt === attempt ? current?.progress : { done: 0, total: texts.length, loading: true, failed: false }) : undefined,
    retry: () => retry(n => n + 1),
    toggle: () => { retry(0); setResult(undefined); setRequestedFor(id => id === recordId ? undefined : recordId); },
    disable: () => { retry(0); setResult(undefined); setRequestedFor(undefined); },
    lines: (enabled || showCached) && result?.recordId === recordId && result?.texts === texts ? result?.lines : undefined,
    palette,
    setPalette: (value: SyntaxPalette) => { setSyntaxPalette(value); setPaletteState(value); },
  };
}
