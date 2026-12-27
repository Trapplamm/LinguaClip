import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useT } from '../utils/i18n';
import type { estimateSyntaxRun, SyntaxProgress } from '../utils/syntaxCache';
import { Btn } from './ui';

export function SyntaxDialog({ title, cancel, children }: { title: string; cancel: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => { dialog?.close(); };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} className="w-[min(92vw,420px)] rounded-2xl border border-line bg-page p-6 text-ink shadow-sheet backdrop:bg-black/50"
      onCancel={e => { e.preventDefault(); cancel(); }} onKeyDown={e => e.stopPropagation()}>
      <h2 className="mb-3 text-lg font-semibold" id={id}>{title}</h2>
      {children}
    </dialog>
  );
}

export function SyntaxEstimateDialog({ estimate, confirm, cancel }: {
  estimate: ReturnType<typeof estimateSyntaxRun>; confirm: () => void; cancel: () => void;
}) {
  const t = useT();
  const { total, missing, low, high } = estimate;
  return (
    <SyntaxDialog title={t('syntax.confirmTitle')} cancel={cancel}>
      <p className="text-sm text-mute">{t('syntax.confirmCounts', { total, missing, cached: total - missing })}</p>
      <p className="mt-3 font-semibold">{t('syntax.confirmTokens', { low: low.toLocaleString(), high: high.toLocaleString() })}</p>
      <p className="mt-1 text-xs text-mute">{t('syntax.confirmHint')}</p>
      <div className="mt-5 flex justify-end gap-2">
        <Btn size="sm" flat onClick={cancel} autoFocus>{t('dialog.cancel')}</Btn>
        <Btn size="sm" tone="ink" onClick={confirm}>{t('syntax.confirmRun')}</Btn>
      </div>
    </SyntaxDialog>
  );
}

type SyntaxStatusProps = { progress?: SyntaxProgress; retry: () => void; overlayClassName?: string };

export function SyntaxStatus({ progress, ...props }: SyntaxStatusProps) {
  if (!progress || (!progress.loading && !progress.failed && !progress.usage)) return null;
  return <SyntaxStatusNotice {...props} progress={progress} />;
}

function SyntaxStatusNotice({ progress, retry, overlayClassName }: SyntaxStatusProps & { progress: SyntaxProgress }) {
  const t = useT();
  const { done, total, loading, failed, usage } = progress;
  const [dismissed, setDismissed] = useState(false);
  const [wasLoading, setWasLoading] = useState(loading);
  const [retryCount, setRetryCount] = useState(0);
  // Dismissing progress also dismisses its result until the next run starts.
  if (loading !== wasLoading) {
    setWasLoading(loading);
    if (loading) setDismissed(false);
  }

  useLayoutEffect(() => {
    if (!overlayClassName || progress.loading || dismissed) return;
    const timer = window.setTimeout(() => setDismissed(true), progress.failed ? 8000 : 4200);
    return () => window.clearTimeout(timer);
  }, [overlayClassName, progress, dismissed, retryCount]);

  if (dismissed) return null;
  const notice = (
    <span className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs" role="status">
      {loading && <progress className="h-1.5 w-12 accent-current" max={Math.max(1, total)} value={done} aria-label={t('syntax.progress', { done, total })} />}
      <span>{t(loading ? 'syntax.progress' : failed ? 'syntax.incomplete' : 'syntax.complete', { done, total })}</span>
      {usage && (
        <span className="pointer-events-auto" title={t('syntax.usageHint')}>
          {t('syntax.usage', { total: (usage.input + usage.output).toLocaleString(), input: usage.input.toLocaleString(), output: usage.output.toLocaleString() })}
          {usage.est && ` · ${t('syntax.estimated')}`}
        </span>
      )}
      {failed && <button type="button" className="pointer-events-auto rounded px-1 font-medium underline" onClick={() => {
        setRetryCount(count => count + 1);
        retry();
      }}>{t('syntax.retry')}</button>}
      <button type="button" className="pointer-events-auto rounded px-1" aria-label={t('common.close')} onClick={() => setDismissed(true)}>×</button>
    </span>
  );
  return overlayClassName ? <div className={overlayClassName}>{notice}</div> : notice;
}
