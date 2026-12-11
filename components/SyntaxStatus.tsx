import { useT } from '../utils/i18n';
import type { SyntaxProgress } from '../utils/syntaxCache';

export function SyntaxStatus({ progress, retry }: { progress?: SyntaxProgress; retry: () => void }) {
  const t = useT();
  if (!progress || (!progress.loading && !progress.failed)) return null;
  const { done, total } = progress;
  return (
    <span className="inline-flex items-center gap-2 text-xs" aria-live="polite">
      {t(progress.loading ? 'syntax.progress' : 'syntax.incomplete', { done, total })}
      {progress.failed && <button type="button" className="pointer-events-auto underline" onClick={retry}>{t('syntax.retry')}</button>}
    </span>
  );
}
