import { useEffect, useState } from 'react';
import { readCacheText } from '../utils/desktop';
import { getSyntaxPalette, setSyntaxPalette } from '../utils/storage';
import { readSyntaxCache, type SyntaxLine, type SyntaxPalette } from '../utils/syntaxCache';

type PrepareSyntax = (id: string, texts: string[], signal: AbortSignal, update: (lines: (SyntaxLine | null)[]) => void) => Promise<void>;

export function useSyntax(prepareSyntax: PrepareSyntax, recordId: string | undefined, texts: string[], available: boolean, showCached = false) {
  const [requestedFor, setRequestedFor] = useState<string>();
  const [result, setResult] = useState<{ recordId: string; texts: string[]; lines: (SyntaxLine | null)[] }>();
  const [palette, setPaletteState] = useState(getSyntaxPalette);
  const enabled = available && !!recordId && requestedFor === recordId;
  const readOnly = !enabled && showCached;
  useEffect(() => {
    if ((!enabled && !readOnly) || !recordId) return;
    const controller = new AbortController();
    const update = (lines: (SyntaxLine | null)[]) => {
      if (!controller.signal.aborted) setResult({ recordId, texts, lines });
    };
    if (enabled) void prepareSyntax(recordId, texts, controller.signal, update).catch(() => {});
    else void readCacheText(recordId, 'syntax').then(raw => update(readSyntaxCache(raw, texts)));
    return () => controller.abort();
  }, [prepareSyntax, enabled, recordId, texts, readOnly]);
  return {
    enabled,
    toggle: () => setRequestedFor(id => id === recordId ? undefined : recordId),
    disable: () => setRequestedFor(undefined),
    lines: (enabled || showCached) && result?.recordId === recordId && result?.texts === texts ? result?.lines : undefined,
    palette,
    setPalette: (value: SyntaxPalette) => { setSyntaxPalette(value); setPaletteState(value); },
  };
}
