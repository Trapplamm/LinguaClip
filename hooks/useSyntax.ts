import { useEffect, useRef, useState } from 'react';
import { aiRouter } from '../utils/aiConfig';
import { readCacheText } from '../utils/desktop';
import { getSyntaxPalette, setSyntaxPalette } from '../utils/storage';
import { estimateSyntaxRun, readSyntaxCache, type SyntaxLine, type SyntaxPalette, type SyntaxProgress, type SyntaxUsage } from '../utils/syntaxCache';

type PrepareSyntax = (id: string, texts: string[], signal: AbortSignal, update: (lines: (SyntaxLine | null)[], progress: SyntaxProgress) => void, retrying?: boolean, language?: string | null) => Promise<void>;

export function useSyntax(prepareSyntax: PrepareSyntax, recordId: string | undefined, texts: string[], available: boolean, showCached = false, language?: string | null) {
  const [attempt, retry] = useState(0);
  const requestId = useRef(0);
  const [proposal, setProposal] = useState<{ recordId: string; texts: string[]; retrying: boolean; estimate: ReturnType<typeof estimateSyntaxRun> }>();
  const [requestedFor, setRequestedFor] = useState<string>();
  const [result, setResult] = useState<{ recordId: string; texts: string[]; lines: (SyntaxLine | null)[]; progress?: SyntaxProgress; attempt: number; priorUsage?: SyntaxUsage }>();
  const [palette, setPaletteState] = useState(getSyntaxPalette);
  const enabled = available && !!recordId && requestedFor === recordId;
  const readOnly = !enabled && showCached;
  useEffect(() => () => { requestId.current++; }, [recordId, texts, available, language]);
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
    if (enabled) void prepareSyntax(recordId, texts, controller.signal, update, attempt > 0, language).catch(() => update([], { done: 0, total: texts.length, failed: true, loading: false }));
    else void readCacheText(recordId, 'syntax').then(raw => update(readSyntaxCache(raw, texts)));
    return () => controller.abort();
  }, [prepareSyntax, enabled, recordId, texts, readOnly, attempt, language]);
  const current = result?.recordId === recordId && result?.texts === texts ? result : undefined;
  const pending = available && proposal?.recordId === recordId && proposal?.texts === texts ? proposal : undefined;
  const cancel = () => { requestId.current++; setProposal(undefined); };
  const disable = () => { cancel(); retry(0); setResult(undefined); setRequestedFor(undefined); };
  const start = (retrying: boolean) => {
    cancel();
    if (retrying) retry(n => n + 1);
    else { retry(0); setResult(undefined); setRequestedFor(recordId); }
  };
  const request = (retrying: boolean) => {
    if (!available || !recordId) return;
    const id = ++requestId.current;
    void readCacheText(recordId, 'syntax').then(raw => {
      if (id !== requestId.current) return;
      const estimate = estimateSyntaxRun(texts, readSyntaxCache(raw, texts), retrying);
      if (estimate.missing && aiRouter('translate')) setProposal({ recordId, texts, retrying, estimate });
      else start(retrying);
    });
  };
  return {
    enabled,
    estimate: pending?.estimate,
    confirm: () => { if (pending) start(pending.retrying); },
    cancel,
    progress: enabled ? (current?.attempt === attempt ? current?.progress : { done: 0, total: texts.length, loading: true, failed: false }) : undefined,
    retry: () => request(true),
    toggle: () => enabled ? disable() : request(false),
    disable,
    lines: (enabled || showCached) && result?.recordId === recordId && result?.texts === texts ? result?.lines : undefined,
    palette,
    setPalette: (value: SyntaxPalette) => { setSyntaxPalette(value); setPaletteState(value); },
  };
}
