import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { GripHorizontal, Move, MoveDiagonal } from 'lucide-react';
import { useT } from '../utils/i18n';
import type { WatchSyntaxDisplay } from '../utils/storage';

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
type Mode = 'height' | 'move' | 'scale';

export function WatchSyntaxDock({ display, save, children }: {
  display: WatchSyntaxDisplay; save: (patch: Partial<WatchSyntaxDisplay>) => void; children: ReactNode;
}) {
  const t = useT();
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: Mode; pointer: number; x: number; y: number; initial: WatchSyntaxDisplay; patch?: Partial<WatchSyntaxDisplay> } | null>(null);
  const [draft, setDraft] = useState<Partial<WatchSyntaxDisplay>>({});
  const state = { ...display, ...(display.locked ? {} : draft) };
  const begin = (e: PointerEvent<HTMLButtonElement>, mode: Mode) => {
    if (display.locked || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { mode, pointer: e.pointerId, x: e.clientX, y: e.clientY, initial: state };
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId || display.locked) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.patch && Math.hypot(dx, dy) < 3) return;
    const width = frame.current?.clientWidth || 1;
    d.patch = d.mode === 'height' ? { dockHeight: clamp(d.initial.dockHeight - dy, 104, Math.max(104, Math.min(360, Math.floor(window.innerHeight * .55)))) }
      : d.mode === 'scale' ? { dockScale: clamp(d.initial.dockScale + (dx + dy) / 240, .8, 1.8) }
      : { dockX: clamp(d.initial.dockX + dx * 100 / width, -25, 25), dockY: clamp(d.initial.dockY + dy, -56, 56) };
    setDraft(d.patch);
  };
  const end = (e: PointerEvent<HTMLButtonElement>, commit = false) => {
    if (drag.current?.pointer !== e.pointerId) return;
    const patch = drag.current.patch;
    drag.current = null;
    setDraft({});
    if (commit && patch && !display.locked) save(patch);
  };
  const bind = (mode: Mode) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => begin(e, mode),
    onPointerMove: move,
    onPointerUp: (e: PointerEvent<HTMLButtonElement>) => end(e, true),
    onPointerCancel: end,
    onLostPointerCapture: end,
  });
  const handle = 'absolute z-10 touch-none rounded bg-white/10 px-2 py-1 text-white/90 hover:bg-white/20';
  return (
    <div ref={frame} data-watch-line data-syntax-dock className="relative shrink-0 bg-[#191817] text-center"
      style={{ height: `min(${state.dockHeight}px,55vh)`, '--watch-syntax-scale': state.dockScale } as CSSProperties}>
      {!display.locked && (
        <>
          <button type="button" {...bind('height')} aria-label={t('syntax.dockHeight')} title={t('syntax.dockHeight')}
            className="absolute inset-x-0 top-0 z-10 flex h-5 touch-none cursor-ns-resize items-center justify-center border-t border-white/30 text-white/80 hover:bg-white/10">
            <GripHorizontal size={18} />
          </button>
          <button type="button" {...bind('move')} aria-label={t('syntax.move')} title={t('syntax.move')} className={`${handle} left-1.5 top-6 cursor-move`}><Move size={14} /></button>
          <button type="button" {...bind('scale')} aria-label={t('syntax.resize')} title={t('syntax.resize')} className={`${handle} bottom-1 right-2 cursor-nwse-resize`}><MoveDiagonal size={14} /></button>
        </>
      )}
      <div className={`absolute inset-0 flex overflow-auto overscroll-contain ${display.locked ? 'px-4 py-2' : 'px-10 pb-3 pt-6'}`}>
        <div className="m-auto max-w-full" style={{ paddingLeft: `${Math.max(0, state.dockX * 2)}%`, paddingRight: `${Math.max(0, -state.dockX * 2)}%`, paddingTop: Math.max(0, state.dockY * 2), paddingBottom: Math.max(0, -state.dockY * 2) }}>
          {children}
        </div>
      </div>
    </div>
  );
}
