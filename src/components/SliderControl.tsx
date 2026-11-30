import { RotateCcw } from 'lucide-react';
import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  computeRulerScale,
  defaultRulerLength,
  overscrollPx,
  rawValueFromDrag,
  rulerOffsetPx,
  snapAndClamp,
  visibleTicks,
} from './rulerMath';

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

  // Commit undo snapshot only once per interaction (pointer drag OR keyboard arrow)
  const committedThisInteraction = useRef(false);

  const handleChange = (nextVal: number) => {
    if (!committedThisInteraction.current) {
      committedThisInteraction.current = true;
      onStartDrag?.();
    }
    onChange(nextVal);
  };

  const resetInteraction = () => {
    committedThisInteraction.current = false;
  };

  const handlePointerDown = () => {
    // Guarantee interaction reset even if pointer is released outside the <input> track
    window.addEventListener('pointerup', resetInteraction, { once: true });
    window.addEventListener('pointercancel', resetInteraction, { once: true });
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
              }}
              title={`Resetar ${label}`}
              aria-label={`Resetar ${label}`}
              className="kino-pill flex h-8 w-8 items-center justify-center text-[var(--ink-2)] hover:text-[var(--ink-1)] lg:h-6 lg:w-6"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
            </button>
          )}
          <span
            className={`font-mono-num min-w-[4rem] text-right text-xs ${
              isDirty ? 'font-bold text-[var(--accent)]' : 'text-[var(--ink-2)]'
            }`}
          >
            {formatted}
          </span>
        </div>
      </div>

      <div className="relative flex items-center">
        {/* Track background */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-white/12"
        >
          <div
            className="absolute inset-y-0 rounded-full bg-[var(--accent)] transition-[left,width] duration-75"
            style={{ left: `${fillLeft}%`, width: `${fillWidth}%` }}
          />
          {isBipolar && (
            <div
              className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white/55"
              style={{ left: `${zeroPct}%` }}
            />
          )}
        </div>
        <input
          type="range"
          aria-label={label}
          className="studio-range relative z-10"
          min={min}
          max={max}
          step={step}
          value={value}
          onPointerDown={handlePointerDown}
          onPointerUp={resetInteraction}
          onPointerCancel={resetInteraction}
          onBlur={resetInteraction}
          onKeyUp={resetInteraction}
          onChange={(e) => handleChange(parseFloat(e.target.value))}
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
  onChange: (value: number) => void;
}

/** Snap band around the default value, in px of finger travel. */
const DETENT_BAND_PX = 6;

/**
 * Ruler dial (régua de ajuste).
 * - Fixed centre needle; the ruler slides underneath and the value is always the tick under the needle.
 * - True 1:1 mapping: dragging N px moves the ruler exactly N px (drag left = increase).
 * - Ticks are generated from values (not array indices), so highlight and position never drift.
 * - Magnetic detent + haptic tick at the default, elastic resistance at the ends,
 *   double-tap to reset, keyboard and mouse-wheel support.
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
  onChange,
}: TickDialProps) {
  const dragRef = useRef<{
    startX: number;
    startVal: number;
    committed: boolean;
    moved: boolean;
    hitDetent: boolean;
  } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number }>({ time: 0, x: 0 });
  const keyCommittedRef = useRef(false);
  const rulerRef = useRef<HTMLDivElement>(null);
  const [halfWidth, setHalfWidth] = useState(200);
  const [overscroll, setOverscroll] = useState(0);
  const [dragging, setDragging] = useState(false);

  const isBipolar = min < 0 && max > 0;
  const formatted = formatParamValue(value, step, unit, isBipolar);
  const span = Math.max(step, max - min);
  const defVal = defaultValue ?? (isBipolar ? 0 : min);
  const isDirty = defaultValue !== undefined && Math.abs(value - defaultValue) > step * 0.5;

  const lengthPx = dragWidthPx ?? defaultRulerLength(span, step);
  const scale = useMemo(() => computeRulerScale(min, max, lengthPx), [min, max, lengthPx]);
  const { pxPerUnit } = scale;
  const ticks = useMemo(
    () => visibleTicks(value, min, max, scale, halfWidth + 24),
    [value, min, max, scale, halfWidth]
  );
  const offset = rulerOffsetPx(value, min, pxPerUnit) + overscroll;
  const changedLo = Math.min(defVal, value);
  const changedHi = Math.max(defVal, value);
  const maxX = (max - min) * pxPerUnit;
  const defX = (defVal - min) * pxPerUnit;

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

  const commitOnce = () => {
    const drag = dragRef.current;
    if (drag && !drag.committed) {
      drag.committed = true;
      onStartDrag?.();
    }
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startVal: value,
      committed: false,
      moved: false,
      hitDetent: Math.abs(value - defVal) <= step * 0.5,
    };
    setDragging(true);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) > 4) drag.moved = true;
    if (!drag.moved) return;

    let raw = rawValueFromDrag(drag.startVal, dx, pxPerUnit);
    const detentBand = DETENT_BAND_PX / pxPerUnit;
    const nearDetent = defaultValue !== undefined && Math.abs(raw - defVal) < detentBand;
    if (nearDetent) {
      raw = defVal;
      if (!drag.hitDetent) {
        drag.hitDetent = true;
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(8);
        }
      }
    } else {
      drag.hitDetent = false;
    }

    setOverscroll(overscrollPx(raw, min, max, pxPerUnit));
    const next = snapAndClamp(raw, min, max, step);
    if (next !== value) {
      commitOnce();
      onChange(next);
    }
  };

  const endDrag = () => {
    dragRef.current = null;
    setDragging(false);
    setOverscroll(0);
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    endDrag();
    if (drag && !drag.moved && defaultValue !== undefined) {
      const now = performance.now();
      if (now - lastTapRef.current.time < 300 && Math.abs(e.clientX - lastTapRef.current.x) < 24) {
        lastTapRef.current = { time: 0, x: 0 };
        if (Math.abs(value - defaultValue) > step * 0.25) {
          onStartDrag?.();
          onChange(defaultValue);
        }
        return;
      }
      lastTapRef.current = { time: now, x: e.clientX };
    }
  };

  const handleWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    const mult = e.shiftKey ? 5 : 1;
    const dir = e.deltaY < 0 || e.deltaX < 0 ? 1 : -1;
    const next = snapAndClamp(value + dir * step * mult, min, max, step);
    if (next !== value) {
      onStartDrag?.();
      onChange(next);
    }
  };

  return (
    <div className="flex h-[100px] w-full flex-col justify-between px-4 py-1 select-none">
      {/* Header: name · value · reset (reset slot always reserved, so nothing shifts) */}
      <div className="flex h-11 items-center justify-between gap-2">
        <span className="truncate text-sm font-semibold text-[var(--ink-1)]">{label}</span>

        <div className="flex shrink-0 items-center gap-1">
          <span
            className={`font-mono-num text-lg font-bold tracking-tight ${
              isDirty ? 'text-[var(--accent)]' : 'text-[var(--ink-1)]'
            }`}
          >
            {formatted}
          </span>
          <button
            type="button"
            disabled={!isDirty || defaultValue === undefined}
            onClick={() => {
              if (defaultValue === undefined) return;
              onStartDrag?.();
              onChange(defaultValue);
            }}
            aria-label={`Zerar ${label}`}
            title={`Zerar ${label}`}
            className={`flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-2)] transition hover:text-[var(--ink-1)] lg:h-9 lg:w-9 ${
              isDirty && defaultValue !== undefined ? 'opacity-100' : 'pointer-events-none opacity-0'
            }`}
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
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onWheel={handleWheel}
        onKeyUp={() => {
          keyCommittedRef.current = false;
        }}
        onBlur={() => {
          keyCommittedRef.current = false;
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
            if (!keyCommittedRef.current) {
              keyCommittedRef.current = true;
              onStartDrag?.();
            }
            onChange(snapAndClamp(target, min, max, step));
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
          <div
            className="absolute inset-y-0 left-1/2 will-change-transform"
            style={{
              transform: `translate3d(${offset.toFixed(2)}px, 0, 0)`,
              transition: dragging ? 'none' : 'transform 160ms ease-out',
            }}
          >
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

        {/* Fixed centre needle */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-1 left-1/2 w-[2.5px] -translate-x-1/2 rounded-full bg-[var(--accent)]"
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
