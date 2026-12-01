import { RotateCcw } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  computeRulerScale,
  defaultRulerLength,
  overscrollPx,
  rawValueFromDrag,
  rulerOffsetPx,
  snapAndClamp,
  stepDecimals,
  visibleTicks,
} from './rulerMath';
import { prefersReducedMotion } from '../ui/motion';
import { hintOnce } from '../ui/toast';

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  defaultValue?: number;
  bipolar?: boolean;
  onStartDrag?: () => void;
  onEndDrag?: () => void;
  onChange: (value: number) => void;
}

export function formatParamValue(value: number, step: number, unit = '', signed = false): string {
  const decimals = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
  const num = Number(value);
  const prefix = signed && num > 0 ? '+' : '';
  return `${prefix}${num.toFixed(decimals)}${unit}`;
}

export function SliderRow({
  label,
  value,
  min,
  max,
  step = 0.01,
  unit = '',
  defaultValue,
  bipolar,
  onStartDrag,
  onEndDrag,
  onChange,
}: SliderRowProps) {
  const isBipolar = bipolar ?? (min < 0 && max > 0);
  const formatted = formatParamValue(value, step, unit, isBipolar);
  const isDirty = defaultValue !== undefined && Math.abs(value - defaultValue) > step * 0.5;
  const span = Math.max(step, max - min);
  const pct = Math.min(100, Math.max(0, ((value - min) / span) * 100));
  const zeroPct = isBipolar ? Math.min(100, Math.max(0, ((0 - min) / span) * 100)) : 0;
  const fillLeft = isBipolar ? Math.min(zeroPct, pct) : 0;
  const fillWidth = isBipolar ? Math.abs(pct - zeroPct) : pct;

  // One undo snapshot per gesture (drag or run of key presses).
  const committedThisInteraction = useRef(false);
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelledEditRef = useRef(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (!editing) return;
    const el = inputRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.select();
  }, [editing]);

  const emit = (raw: number) => {
    const next = snapAndClamp(raw, min, max, step);
    if (!committedThisInteraction.current) {
      committedThisInteraction.current = true;
      onStartDrag?.();
    }
    if (next !== value) onChange(next);
  };

  const valueAt = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return value;
    const r = el.getBoundingClientRect();
    const t = r.width > 0 ? (clientX - r.left) / r.width : 0;
    return min + Math.min(1, Math.max(0, t)) * (max - min);
  };

  const endInteraction = () => {
    const wasActive = draggingRef.current || committedThisInteraction.current;
    draggingRef.current = false;
    committedThisInteraction.current = false;
    if (wasActive) {
      onEndDrag?.();
    }
  };

  const startEditing = () => {
    cancelledEditRef.current = false;
    setDraft(Number(value.toFixed(stepDecimals(step))).toString());
    setEditing(true);
  };

  const commitDraft = () => {
    if (cancelledEditRef.current) {
      cancelledEditRef.current = false;
      setEditing(false);
      return;
    }
    const parsed = Number(draft.trim().replace(',', '.'));
    setEditing(false);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(max, Math.max(min, Number(parsed.toFixed(stepDecimals(step)))));
    if (clamped !== value) {
      onStartDrag?.();
      onChange(clamped);
      onEndDrag?.();
    }
  };

  // Pointer capture keeps every move routed here even when a fast drag leaves the track,
  // and the fill + thumb are drawn from the same value, so they can never come apart.
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus({ preventScroll: true });
    draggingRef.current = true;
    emit(valueAt(e.clientX));
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    emit(valueAt(e.clientX));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const big = (max - min) / 10;
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = value + (e.shiftKey ? big : step);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = value - (e.shiftKey ? big : step);
    else if (e.key === 'PageUp') next = value + big;
    else if (e.key === 'PageDown') next = value - big;
    else if (e.key === 'Home') next = min;
    else if (e.key === 'End') next = max;
    if (next === null) return;
    e.preventDefault();
    emit(next);
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-[var(--ink-2)]">{label}</span>
        <div className="flex items-center gap-1.5">
          {isDirty && defaultValue !== undefined && (
            <button
              type="button"
              onClick={() => {
                onStartDrag?.();
                onChange(defaultValue);
                onEndDrag?.();
              }}
              title={`Zerar ${label}`}
              aria-label={`Zerar ${label}`}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--pill-bg)] text-[var(--ink-2)] transition-transform hover:text-[var(--ink-1)] active:scale-[0.96] lg:h-6 lg:w-6"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
            </button>
          )}
          <div className="flex h-6 w-[4.25rem] items-center justify-end">
            {editing ? (
              <input
                ref={inputRef}
                type="number"
                inputMode="decimal"
                min={min}
                max={max}
                step={step}
                value={draft}
                aria-label={`Valor de ${label}`}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={commitDraft}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitDraft();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    cancelledEditRef.current = true;
                    setEditing(false);
                  }
                }}
                className="font-mono-num h-6 w-full [appearance:textfield] rounded bg-[var(--surface-2)] px-1 text-right text-[16px] text-[var(--ink-1)] ring-1 ring-[var(--accent)] outline-none sm:text-xs [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
            ) : (
              <button
                type="button"
                onClick={startEditing}
                title={`Editar valor de ${label}`}
                aria-label={`Editar valor de ${label}: ${formatted}`}
                className={`font-mono-num h-6 w-full cursor-text rounded px-1 text-right text-xs transition-colors hover:bg-[var(--surface-2)] ${
                  isDirty ? 'font-bold text-[var(--accent)]' : 'text-[var(--ink-2)]'
                }`}
              >
                {formatted}
              </button>
            )}
          </div>
        </div>
      </div>

      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={formatted}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endInteraction}
        onPointerCancel={endInteraction}
        onLostPointerCapture={endInteraction}
        onKeyDown={onKeyDown}
        onKeyUp={() => endInteraction()}
        onBlur={endInteraction}
        onDoubleClick={() => {
          if (defaultValue === undefined) return;
          onStartDrag?.();
          onChange(defaultValue);
          onEndDrag?.();
        }}
        className="group relative h-8 cursor-pointer touch-none outline-none select-none [@media(pointer:coarse)]:h-11"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-white/12"
        >
          <div className="absolute inset-y-0 bg-[var(--accent)]" style={{ left: `${fillLeft}%`, width: `${fillWidth}%` }} />
          {isBipolar && (
            <div className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white/55" style={{ left: `${zeroPct}%` }} />
          )}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--accent)] bg-[var(--ink-1)] shadow-[0_2px_6px_rgba(0,0,0,0.55)] transition-transform group-hover:scale-110 group-focus-visible:ring-2 group-focus-visible:ring-[var(--accent)] group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-[var(--surface-1)] [@media(pointer:coarse)]:h-6 [@media(pointer:coarse)]:w-6"
          style={{ left: `${pct}%` }}
        />
      </div>
    </div>
  );
}

interface TickDialProps {
  /** @deprecated short code chips were removed from the dial header; kept for call-site compatibility. */
  code?: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  defaultValue?: number;
  /** Physical length in px of the whole min→max range (default depends on step count). */
  dragWidthPx?: number;
  onStartDrag?: () => void;
  onEndDrag?: () => void;
  onChange: (value: number) => void;
  /** Shown right after the name (e.g. the "more options" button). */
  headerAction?: ReactNode;
}

/** Snap band around the default value, in px of finger travel. */
const DETENT_BAND_PX = 6;
/** Minimum release velocity (px/ms) to trigger inertia deceleration tail. */
const INERTIA_VELOCITY_THRESHOLD = 0.15;

/**
 * Ruler dial (régua de ajuste).
 * - Fixed centre needle; the ruler slides underneath and the value is always the tick under the needle.
 * - True 1:1 mapping: dragging N px moves the ruler exactly N px (drag left = increase).
 * - Sub-pixel DOM transform during drag (zero React re-renders for offset) + rAF-throttled commits.
 * - Magnetic detent + visual ring/label flash + haptic tick at the default, elastic resistance at the ends,
 *   short deceleration tail on flick, double-tap to reset, keyboard and mouse-wheel support.
 */
export function TickDial({
  label,
  value,
  min,
  max,
  step = 0.01,
  unit = '',
  defaultValue,
  dragWidthPx,
  onStartDrag,
  onEndDrag,
  onChange,
  headerAction,
}: TickDialProps) {
  const dragRef = useRef<{
    startX: number;
    startVal: number;
    committed: boolean;
    moved: boolean;
    hitDetent: boolean;
    samples: { x: number; t: number }[];
  } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number }>({ time: 0, x: 0 });
  const keyCommittedRef = useRef(false);
  const rulerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const liveRawRef = useRef(value);
  const lastCommittedRef = useRef(value);
  const commitRafRef = useRef<number | null>(null);
  const pendingCommitRef = useRef<number | null>(null);
  const inertiaRafRef = useRef<number | null>(null);
  const resetAnimateRef = useRef(false);
  const detentTimerRef = useRef<number | null>(null);
  const onStartDragRef = useRef(onStartDrag);
  onStartDragRef.current = onStartDrag;
  const onEndDragRef = useRef(onEndDrag);
  onEndDragRef.current = onEndDrag;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [halfWidth, setHalfWidth] = useState(200);
  const [detentFlash, setDetentFlash] = useState(false);

  const isBipolar = min < 0 && max > 0;
  const formatted = formatParamValue(value, step, unit, isBipolar);
  const span = Math.max(step, max - min);
  const defVal = defaultValue ?? (isBipolar ? 0 : min);
  const isDirty = defaultValue !== undefined && Math.abs(value - defaultValue) > step * 0.5;

  const lengthPx = dragWidthPx ?? defaultRulerLength(span, step);
  const scale = useMemo(() => computeRulerScale(min, max, lengthPx), [min, max, lengthPx]);
  const { pxPerUnit } = scale;
  const ticks = useMemo(
    () => visibleTicks(value, min, max, scale, halfWidth + 48),
    [value, min, max, scale, halfWidth]
  );
  const changedLo = Math.min(defVal, value);
  const changedHi = Math.max(defVal, value);
  const maxX = (max - min) * pxPerUnit;
  const defX = (defVal - min) * pxPerUnit;

  const applyTrackTransform = (offsetPx: number, transitionValue: string) => {
    const el = trackRef.current;
    if (!el) return;
    el.style.transition = transitionValue;
    el.style.transform = `translate3d(${offsetPx.toFixed(2)}px, 0, 0)`;
  };

  const triggerDetentFeedback = () => {
    setDetentFlash(true);
    if (detentTimerRef.current !== null) {
      window.clearTimeout(detentTimerRef.current);
    }
    detentTimerRef.current = window.setTimeout(() => {
      detentTimerRef.current = null;
      setDetentFlash(false);
    }, 180);
  };

  useLayoutEffect(() => {
    const el = rulerRef.current;
    if (!el) return;
    const measure = () => setHalfWidth(Math.max(80, el.clientWidth / 2));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Keep DOM transform synced with external value changes when not actively dragging or coasting.
  useLayoutEffect(() => {
    if (dragRef.current || inertiaRafRef.current !== null) return;
    liveRawRef.current = value;
    lastCommittedRef.current = value;
    const shouldAnimate = resetAnimateRef.current && !prefersReducedMotion();
    resetAnimateRef.current = false;
    applyTrackTransform(
      rulerOffsetPx(value, min, pxPerUnit),
      shouldAnimate ? 'transform var(--dur-base) var(--ease-out)' : 'none'
    );
  }, [value, min, pxPerUnit]);

  useEffect(() => {
    return () => {
      if (commitRafRef.current !== null) cancelAnimationFrame(commitRafRef.current);
      if (inertiaRafRef.current !== null) cancelAnimationFrame(inertiaRafRef.current);
      if (detentTimerRef.current !== null) window.clearTimeout(detentTimerRef.current);
    };
  }, []);

  const commitOnce = (drag: NonNullable<typeof dragRef.current>) => {
    if (!drag.committed) {
      drag.committed = true;
      onStartDragRef.current?.();
    }
  };

  const scheduleCommit = (snapped: number) => {
    if (snapped === lastCommittedRef.current && pendingCommitRef.current === null) return;
    pendingCommitRef.current = snapped;
    if (commitRafRef.current !== null) return;
    commitRafRef.current = requestAnimationFrame(() => {
      commitRafRef.current = null;
      const next = pendingCommitRef.current;
      pendingCommitRef.current = null;
      const drag = dragRef.current;
      if (next === null || next === lastCommittedRef.current) return;
      if (drag) commitOnce(drag);
      lastCommittedRef.current = next;
      onChangeRef.current(next);
    });
  };

  const flushPendingCommit = (drag: NonNullable<typeof dragRef.current>) => {
    if (commitRafRef.current !== null) {
      cancelAnimationFrame(commitRafRef.current);
      commitRafRef.current = null;
    }
    const next = pendingCommitRef.current;
    pendingCommitRef.current = null;
    if (next !== null && next !== lastCommittedRef.current) {
      commitOnce(drag);
      lastCommittedRef.current = next;
      onChangeRef.current(next);
    }
  };

  const cancelInertia = () => {
    if (inertiaRafRef.current !== null) {
      cancelAnimationFrame(inertiaRafRef.current);
      inertiaRafRef.current = null;
      onEndDragRef.current?.();
    }
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    cancelInertia();
    if (commitRafRef.current !== null) {
      cancelAnimationFrame(commitRafRef.current);
      commitRafRef.current = null;
    }
    pendingCommitRef.current = null;
    e.currentTarget.setPointerCapture(e.pointerId);

    const startVal = Math.min(max, Math.max(min, liveRawRef.current));
    const now = performance.now();
    dragRef.current = {
      startX: e.clientX,
      startVal,
      committed: false,
      moved: false,
      hitDetent: Math.abs(startVal - defVal) <= step * 0.5,
      samples: [{ x: e.clientX, t: now }],
    };
    applyTrackTransform(rulerOffsetPx(startVal, min, pxPerUnit), 'none');
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const now = performance.now();
    const dx = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) > 4) drag.moved = true;
    if (!drag.moved) return;

    drag.samples.push({ x: e.clientX, t: now });
    while (drag.samples.length > 2 && now - drag.samples[0].t > 85) {
      drag.samples.shift();
    }

    let raw = rawValueFromDrag(drag.startVal, dx, pxPerUnit);
    const detentBand = DETENT_BAND_PX / pxPerUnit;
    const nearDetent = defaultValue !== undefined && Math.abs(raw - defVal) < detentBand;
    if (nearDetent) {
      raw = defVal;
      if (!drag.hitDetent) {
        drag.hitDetent = true;
        triggerDetentFeedback();
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(8);
        }
      }
    } else {
      drag.hitDetent = false;
    }

    liveRawRef.current = raw;
    const clampedRaw = Math.min(max, Math.max(min, raw));
    const offsetPx = rulerOffsetPx(clampedRaw, min, pxPerUnit) + overscrollPx(raw, min, max, pxPerUnit);
    applyTrackTransform(offsetPx, 'none');

    const next = snapAndClamp(raw, min, max, step);
    scheduleCommit(next);
  };

  const handlePointerCancel = () => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    flushPendingCommit(drag);
    liveRawRef.current = lastCommittedRef.current;
    applyTrackTransform(rulerOffsetPx(lastCommittedRef.current, min, pxPerUnit), 'none');
    if (drag.committed) {
      onEndDragRef.current?.();
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    flushPendingCommit(drag);

    if (!drag.moved) {
      if (defaultValue !== undefined) {
        const now = performance.now();
        if (now - lastTapRef.current.time < 300 && Math.abs(e.clientX - lastTapRef.current.x) < 24) {
          lastTapRef.current = { time: 0, x: 0 };
          if (Math.abs(value - defaultValue) > step * 0.25) {
            resetAnimateRef.current = true;
            onStartDragRef.current?.();
            onChangeRef.current(defaultValue);
            onEndDragRef.current?.();
          }
          return;
        }
        lastTapRef.current = { time: now, x: e.clientX };
      }
      if (drag.committed) onEndDragRef.current?.();
      return;
    }

    if (defaultValue !== undefined) hintOnce('dial-reset', 'Dica: toque duas vezes na régua para voltar ao padrão.');

    const now = performance.now();
    const samples = drag.samples;
    let vx = 0;
    if (samples.length >= 2 && now - samples[samples.length - 1].t < 60) {
      const first = samples[0];
      const last = samples[samples.length - 1];
      const dt = last.t - first.t;
      if (dt >= 8) vx = (last.x - first.x) / dt;
    }

    const startRaw = Math.min(max, Math.max(min, liveRawRef.current));
    const canCoast =
      !prefersReducedMotion() &&
      Math.abs(vx) > INERTIA_VELOCITY_THRESHOLD &&
      liveRawRef.current > min &&
      liveRawRef.current < max;

    if (canCoast) {
      const duration = Math.min(220, Math.max(100, Math.abs(vx) * 140));
      const totalDx = (vx * duration) / 3;
      const targetRaw = Math.min(max, Math.max(min, startRaw - totalDx / pxPerUnit));
      let targetVal = snapAndClamp(targetRaw, min, max, step);
      const detentBand = (DETENT_BAND_PX * 1.2) / pxPerUnit;
      if (defaultValue !== undefined && Math.abs(targetRaw - defVal) < detentBand) {
        targetVal = defaultValue;
      }

      if (Math.abs(targetVal - startRaw) >= step * 0.05 || targetVal !== lastCommittedRef.current) {
        let hadCommitted = drag.committed;
        let hitDetentDuringCoast = drag.hitDetent;
        const t0 = performance.now();

        const stepInertia = (frameNow: number) => {
          const p = Math.min(1, (frameNow - t0) / duration);
          const eased = 1 - Math.pow(1 - p, 3);
          const curRaw = startRaw + (targetVal - startRaw) * eased;
          liveRawRef.current = curRaw;
          applyTrackTransform(rulerOffsetPx(curRaw, min, pxPerUnit), 'none');

          if (defaultValue !== undefined && !hitDetentDuringCoast && Math.abs(curRaw - defVal) < detentBand) {
            hitDetentDuringCoast = true;
            triggerDetentFeedback();
          }

          const snapped = snapAndClamp(curRaw, min, max, step);
          if (snapped !== lastCommittedRef.current) {
            if (!hadCommitted) {
              hadCommitted = true;
              onStartDragRef.current?.();
            }
            lastCommittedRef.current = snapped;
            onChangeRef.current(snapped);
          }

          if (p < 1) {
            inertiaRafRef.current = requestAnimationFrame(stepInertia);
            return;
          }

          inertiaRafRef.current = null;
          liveRawRef.current = targetVal;
          applyTrackTransform(rulerOffsetPx(targetVal, min, pxPerUnit), 'none');
          if (targetVal !== lastCommittedRef.current) {
            if (!hadCommitted) {
              hadCommitted = true;
              onStartDragRef.current?.();
            }
            lastCommittedRef.current = targetVal;
            onChangeRef.current(targetVal);
          }
          if (hadCommitted) {
            onEndDragRef.current?.();
          }
        };

        inertiaRafRef.current = requestAnimationFrame(stepInertia);
        return;
      }
    }

    const hadOverscroll = liveRawRef.current < min || liveRawRef.current > max;
    liveRawRef.current = lastCommittedRef.current;
    applyTrackTransform(
      rulerOffsetPx(lastCommittedRef.current, min, pxPerUnit),
      hadOverscroll && !prefersReducedMotion() ? 'transform var(--dur-base) var(--ease-out)' : 'none'
    );
    if (drag.committed) {
      onEndDragRef.current?.();
    }
  };

  const handleWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    cancelInertia();
    const mult = e.shiftKey ? 5 : 1;
    const dir = e.deltaY < 0 || e.deltaX < 0 ? 1 : -1;
    const next = snapAndClamp(value + dir * step * mult, min, max, step);
    if (next !== value) {
      onStartDragRef.current?.();
      onChangeRef.current(next);
      onEndDragRef.current?.();
    }
  };

  return (
    <div className="flex h-[100px] w-full flex-col justify-between px-4 py-1 select-none">
      {/* Header: name · value · reset (reset slot always reserved, so nothing shifts) */}
      <div className="flex h-11 items-center justify-between gap-2">
        <span
          className={`truncate text-sm font-semibold transition-colors duration-[var(--dur-fast)] ${
            detentFlash ? 'text-[var(--accent)]' : 'text-[var(--ink-1)]'
          }`}
        >
          {label}
        </span>
        {headerAction}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <span
            className={`font-mono-num text-lg font-bold tracking-tight transition-colors duration-[var(--dur-fast)] ${
              isDirty || detentFlash ? 'text-[var(--accent)]' : 'text-[var(--ink-1)]'
            }`}
          >
            {formatted}
          </span>
          <button
            type="button"
            disabled={!isDirty || defaultValue === undefined}
            onClick={() => {
              if (defaultValue === undefined) return;
              cancelInertia();
              resetAnimateRef.current = true;
              onStartDragRef.current?.();
              onChangeRef.current(defaultValue);
              onEndDragRef.current?.();
            }}
            aria-label={`Zerar ${label}`}
            title={`Zerar ${label}`}
            className={`flex h-11 w-11 items-center justify-center rounded-full transition duration-[var(--dur-fast)] hover:text-[var(--ink-1)] lg:h-9 lg:w-9 ${
              detentFlash ? 'text-[var(--accent)]' : 'text-[var(--ink-2)]'
            } ${isDirty && defaultValue !== undefined ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
          >
            <RotateCcw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Ruler */}
      <div
        ref={rulerRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={formatted}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onLostPointerCapture={handlePointerCancel}
        onWheel={handleWheel}
        onKeyUp={() => {
          if (keyCommittedRef.current) {
            keyCommittedRef.current = false;
            onEndDragRef.current?.();
          }
        }}
        onBlur={() => {
          if (keyCommittedRef.current) {
            keyCommittedRef.current = false;
            onEndDragRef.current?.();
          }
        }}
        onKeyDown={(e) => {
          const big = step * 5;
          let target: number | null = null;
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') target = value + (e.shiftKey ? big : step);
          else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') target = value - (e.shiftKey ? big : step);
          else if (e.key === 'PageUp') target = value + big;
          else if (e.key === 'PageDown') target = value - big;
          else if (e.key === 'Home') target = min;
          else if (e.key === 'End') target = max;
          if (target !== null) {
            e.preventDefault();
            cancelInertia();
            if (!keyCommittedRef.current) {
              keyCommittedRef.current = true;
              onStartDragRef.current?.();
            }
            onChangeRef.current(snapAndClamp(target, min, max, step));
          }
        }}
        className="relative h-11 cursor-ew-resize touch-none overflow-hidden rounded-xl bg-[var(--pill-bg)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        {/* Sliding ruler (faded at both edges) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            maskImage: 'linear-gradient(to right, transparent, #000 22%, #000 78%, transparent)',
            WebkitMaskImage: 'linear-gradient(to right, transparent, #000 22%, #000 78%, transparent)',
          }}
        >
          <div ref={trackRef} data-ruler-track className="absolute inset-y-0 left-1/2 will-change-transform">
            {ticks.map((t) => {
              const changed = t.value >= changedLo - 1e-9 && t.value <= changedHi + 1e-9 && isDirty;
              return (
                <span
                  key={t.key}
                  className="absolute top-1/2 w-[1.5px] rounded-full"
                  style={{
                    left: `${t.x.toFixed(2)}px`,
                    height: t.major ? '20px' : '10px',
                    transform: 'translate(-50%, -50%)',
                    backgroundColor: changed ? 'var(--accent)' : 'var(--ink-1)',
                    opacity: changed ? 0.9 : t.major ? 0.6 : 0.3,
                  }}
                />
              );
            })}
            {/* End caps mark the real limits of the range */}
            {[0, maxX].map((x, i) => (
              <span
                key={`cap-${i}`}
                className="absolute top-1/2 w-[2px] rounded-full bg-[var(--ink-1)]"
                style={{ left: `${x.toFixed(2)}px`, height: '26px', transform: 'translate(-50%, -50%)', opacity: 0.75 }}
              />
            ))}
            {/* Default value marker sits on its own tick and moves with the ruler */}
            {defaultValue !== undefined && (
              <span
                className="absolute top-1 h-1.5 w-1.5 rounded-full bg-[var(--ink-1)]"
                style={{ left: `${defX.toFixed(2)}px`, transform: 'translateX(-50%)', opacity: 0.85 }}
              />
            )}
          </div>
        </div>

        {/* Fixed centre needle + glow-free magnetic detent ring highlight */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute top-1/2 left-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--accent)] transition-opacity duration-[var(--dur-fast)] ${
            detentFlash ? 'opacity-100' : 'opacity-0'
          }`}
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-1 left-1/2 w-[2.5px] -translate-x-1/2 rounded-full transition-colors duration-[var(--dur-fast)] ${
            detentFlash ? 'bg-[var(--ink-1)]' : 'bg-[var(--accent)]'
          }`}
        />
      </div>
    </div>
  );
}

interface ToggleRowProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function ToggleRow({ label, description, checked, onChange }: ToggleRowProps) {
  return (
    <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 py-1">
      <div className="min-w-0">
        <span className="block text-xs font-semibold text-[var(--ink-1)]">{label}</span>
        {description && (
          <span className="block text-xs text-[var(--ink-3)]">{description}</span>
        )}
      </div>
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="studio-switch"
      />
    </label>
  );
}

interface SelectRowProps {
  label: string;
  value: string | number;
  options: { value: string | number; label: string }[];
  onChange: (value: string) => void;
}

export function SelectRow({ label, value, options, onChange }: SelectRowProps) {
  const selectId = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={selectId} className="block text-xs font-medium text-[var(--ink-2)]">
        {label}
      </label>
      <select
        id={selectId}
        name={selectId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="studio-select"
      >
        {options.map((opt) => (
          <option key={String(opt.value)} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

interface ColorRowProps {
  label: string;
  value: string;
  onStartEdit?: () => void;
  onChange: (hex: string) => void;
}

export function ColorRow({ label, value, onStartEdit, onChange }: ColorRowProps) {
  const started = useRef(false);
  return (
    <div className="flex min-h-[44px] items-center justify-between gap-2 py-1">
      <span className="text-xs font-semibold text-[var(--ink-1)]">{label}</span>
      <div className="flex items-center gap-2.5">
        <span className="font-mono-num text-xs text-[var(--ink-2)] uppercase">{value}</span>
        <input
          type="color"
          aria-label={label}
          value={value}
          onBlur={() => {
            started.current = false;
          }}
          onChange={(e) => {
            if (!started.current) {
              started.current = true;
              onStartEdit?.();
            }
            onChange(e.target.value);
          }}
          className="h-10 w-12 cursor-pointer rounded-full border border-[var(--border-strong)] bg-[var(--surface-2)] p-1 lg:h-8 lg:w-10"
        />
      </div>
    </div>
  );
}
