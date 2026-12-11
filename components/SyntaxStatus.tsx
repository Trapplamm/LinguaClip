import { useT } from '../utils/i18n';
import type { SyntaxProgress } from '../utils/syntaxCache';

export function SyntaxStatus({ progress, retry }: { progress?: SyntaxProgress; retry: () => void }) {
  const t = useT();
  if (!progress || (!progress.loading && !progress.failed && !progress.usage)) return null;
  const { done, total, loading, failed, usage } = progress;
  return (
    <span className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs" role="status">
      {loading && <progress className="h-1.5 w-12 accent-current" max={Math.max(1, total)} value={done} aria-label={t('syntax.progress', { done, total })} />}
      <span>{t(loading ? 'syntax.progress' : failed ? 'syntax.incomplete' : 'syntax.complete', { done, total })}</span>
      {usage && (
        <span className="pointer-events-auto" title={t('syntax.usageHint')}>
          {t('syntax.usage', { total: (usage.input + usage.output).toLocaleString(), input: usage.input.toLocaleString(), output: usage.output.toLocaleString() })}
          {usage.est && ` · ${t('syntax.estimated')}`}
        </span>
      )}
      {failed && <button type="button" className="pointer-events-auto rounded px-1 font-medium underline" onClick={retry}>{t('syntax.retry')}</button>}
    </span>
  );
}
