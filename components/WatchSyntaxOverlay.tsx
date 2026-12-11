import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { GripHorizontal, MoveDiagonal } from 'lucide-react';
import { fitBox } from '../utils/subtitleMask';
import { useT } from '../utils/i18n';
import { DEFAULT_WATCH_SYNTAX_BOX, type WatchSyntaxBox } from '../utils/storage';

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
type Drag = { id: number; x: number; y: number; start: WatchSyntaxBox; resize: boolean; sx: number; sy: number; next?: WatchSyntaxBox };

export function WatchSyntaxOverlay({ value, onSave, bottom, offset = 0, scale = DEFAULT_WATCH_SYNTAX_BOX.scale, video, locked = false, children }: {
  value: WatchSyntaxBox | null; onSave: (value: WatchSyntaxBox) => void; bottom: number; offset?: number; scale?: number; locked?: boolean; video: RefObject<HTMLVideoElement | null>; children: ReactNode;
}) {
  const t = useT();
  const frame = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [draft, setDraft] = useState<WatchSyntaxBox>();
  const [metrics, setMetrics] = useState({ w: 0, h: 0, x: 0, y: 0, viewportH: 0, bw: 0, bh: 0 });
  useLayoutEffect(() => {
    const outer = frame.current, inner = box.current;
    if (!outer || !inner) return;
    const media = video.current;
    const measure = () => {
      const w = outer.clientWidth, h = outer.clientHeight;
      const picture = media && fitBox(w, h, media.videoWidth, media.videoHeight);
      setMetrics({ w: picture?.width ?? w, h: picture?.height ?? h, x: picture?.left ?? 0,
        y: picture?.top ?? 0, viewportH: h, bw: inner.offsetWidth, bh: inner.offsetHeight });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(outer);
    observer.observe(inner);
    media?.addEventListener('resize', measure);
    measure();
    return () => { observer.disconnect(); media?.removeEventListener('resize', measure); };
  }, [video]);
  useLayoutEffect(() => { if (locked) { drag.current = null; setDraft(undefined); } }, [locked]);
  const { w, h, x, y, viewportH, bw, bh } = metrics;
  const state = draft ?? value ?? { ...DEFAULT_WATCH_SYNTAX_BOX, scale };
  const left = clamp(w * state.xPct / 100 - bw / 2, 12, Math.max(12, w - bw - 12));
  const top = clamp((draft || value ? h * state.yPct / 100 - bh : viewportH - y - bottom - bh) + offset, 10, Math.max(10, h - bh - 10));
  const start = (e: PointerEvent<HTMLButtonElement>, resize: boolean, sx = 1, sy = 1) => {
    if (e.button !== 0 || drag.current || !w || !h) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, resize, sx, sy,
      start: { xPct: (left + bw / 2) * 100 / w, yPct: (top + bh - offset) * 100 / h, scale: state.scale } };
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const active = drag.current;
    if (!active || e.pointerId !== active.id) return;
    const dx = e.clientX - active.x, dy = e.clientY - active.y;
    if (!active.next && Math.hypot(dx, dy) <= 3) return;
    const origin = active.start;
    active.next = active.resize
      ? { ...origin, scale: clamp(origin.scale + (dx * active.sx + dy * active.sy) / 240, 0.8, 1.8) }
      : { ...origin, xPct: clamp(origin.xPct + dx * 100 / w, 0, 100), yPct: clamp(origin.yPct + dy * 100 / h, 0, 100) };
    setDraft(active.next);
  };
  const finish = (e: PointerEvent<HTMLButtonElement>, save: boolean) => {
    const active = drag.current;
    if (!active || active.id !== e.pointerId) return;
    drag.current = null;
    setDraft(undefined);
    if (save && active.next) onSave(active.next);
  };
  const handlers = (resize: boolean, sx = 1, sy = 1) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => start(e, resize, sx, sy),
    onPointerMove: move,
    onPointerUp: (e: PointerEvent<HTMLButtonElement>) => finish(e, true),
    onPointerCancel: (e: PointerEvent<HTMLButtonElement>) => finish(e, false),
    onLostPointerCapture: (e: PointerEvent<HTMLButtonElement>) => finish(e, false),
  });
  const handle = 'pointer-events-auto touch-none h-6 rounded bg-black/70 px-2 text-white opacity-60 hover:opacity-100 group-hover:opacity-100 focus-visible:opacity-100';
  return (
    <div ref={frame} className="pointer-events-none absolute inset-0 z-20">
      <div ref={box} data-watch-line className="group absolute w-max flex flex-col items-center"
        style={{ left: x + left, top: y + top, maxWidth: Math.max(0, w - 24), maxHeight: Math.max(0, h - 20), visibility: w ? undefined : 'hidden', '--watch-syntax-scale': state.scale } as CSSProperties}>
        {!locked && <button type="button" className={`${handle} shrink-0 cursor-move`} title={t('syntax.move')} aria-label={t('syntax.move')} {...handlers(false)}>
          <GripHorizontal size={17} />
        </button>}
        <div className="max-w-full min-h-0 overflow-auto">{children}</div>
        {!locked && (['nw', 'ne', 'sw', 'se'] as const).map(corner => (
          <button key={corner} type="button" className={`${handle} absolute ${corner[0] === 'n' ? 'top-0' : 'bottom-0'} ${corner[1] === 'w' ? 'left-0' : 'right-0'} ${corner === 'nw' || corner === 'se' ? 'cursor-nwse-resize' : 'cursor-nesw-resize'}`}
            title={t('syntax.resize')} aria-label={t('syntax.resize')} {...handlers(true, corner[1] === 'w' ? -1 : 1, corner[0] === 'n' ? -1 : 1)}>
            <MoveDiagonal size={14} />
          </button>
        ))}
      </div>
    </div>
  );
}
