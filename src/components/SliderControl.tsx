import { RotateCcw } from 'lucide-react';
import { useId, useRef, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';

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
  code?: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  defaultValue?: number;
  /** Adaptive finer drag sensitivity for wide angular/hue ranges (default: auto) */
  dragWidthPx?: number;
  onStartDrag?: () => void;
  onChange: (value: number) => void;
}

const DIAL_TICK_COUNT = 25;
const DIAL_TICK_INDICES = Array.from({ length: DIAL_TICK_COUNT }, (_, i) => i);

/**
 * Kino Flux TickDial 2.0 — Luminous Optical Ribbon.
 * - Moves 1:1 in the SAME direction as the thumb/pointer
 * - Visual default detent dot + soft magnetic snap + subtle haptic tick
 * - Fixed 96px slot height with reserved Reset slot (zero layout shift!)
 * - Supports drag, double-tap reset, keyboard arrows, and desktop mouse-wheel
 */
export function TickDial({
  code,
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

  const isBipolar = min < 0 && max > 0;
  const formatted = formatParamValue(value, step, unit, isBipolar);
  const span = Math.max(step, max - min);
  const pct = Math.min(100, Math.max(0, ((value - min) / span) * 100));
  const defVal = defaultValue ?? (isBipolar ? 0 : min);
  const defPct = Math.min(100, Math.max(0, ((defVal - min) / span) * 100));

  // Positive offset moves ticks WITH the user's finger (right = right, left = left)
  const offsetPx = ((pct - 50) / 50) * 68;
  const isDirty = defaultValue !== undefined && Math.abs(value - defaultValue) > step * 0.5;

  // Adaptive sweep width: wide ranges with fine steps (e.g. Horizon -45..+45 step 0.5) get smoother control
  const stepCount = span / Math.max(1e-6, step);
  const sweepPx = dragWidthPx ?? (stepCount > 140 ? 280 : 210);

  const snapAndClamp = (raw: number) => {
    const snapped = Math.round((raw - min) / step) * step + min;
    const clamped = Math.min(max, Math.max(min, snapped));
    const decimals = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
    return Number(clamped.toFixed(decimals));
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
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) > 4) drag.moved = true;

    let raw = drag.startVal + (dx / sweepPx) * span;
    const detentBand = span * 0.022;
    const nearDetent = defaultValue !== undefined && Math.abs(raw - defVal) < detentBand;
    if (nearDetent) {
      raw = defVal;
      if (!drag.hitDetent) {
        drag.hitDetent = true;
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(6);
        }
      }
    } else {
      drag.hitDetent = false;
    }

    const next = snapAndClamp(raw);
    if (next !== value) {
      if (!drag.committed) {
        drag.committed = true;
        onStartDrag?.();
      }
      onChange(next);
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag && !drag.moved && defaultValue !== undefined) {
      const now = performance.now();
      if (now - lastTapRef.current.time < 280 && Math.abs(e.clientX - lastTapRef.current.x) < 18) {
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

  const endDrag = () => {
    dragRef.current = null;
  };

  const handleWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const mult = e.shiftKey ? 5 : 1;
    const dir = e.deltaY < 0 || e.deltaX > 0 ? 1 : -1;
    const next = snapAndClamp(value + dir * step * mult);
    if (next !== value) {
      onStartDrag?.();
      onChange(next);
    }
  };

  return (
    <div className="flex h-[100px] w-full flex-col justify-between px-4 py-1 select-none">
      {/* Header Row — Fixed 44px height so Reset never shifts layout and hits 44x44px touch target! */}
      <div className="flex h-11 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {code && (
            <span className="font-mono-num shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--pill-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--ink-2)]">
              {code}
            </span>
          )}
          <span className="truncate text-sm font-semibold text-[var(--ink-1)]">{label}</span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="font-mono-num text-lg font-bold tracking-tight text-[var(--accent)]">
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
            aria-label={`Resetar ${label}`}
            title={`Resetar ${label}`}
            className={`kino-pill flex h-11 w-11 items-center justify-center text-[var(--ink-1)] transition lg:h-9 lg:w-9 ${
              isDirty && defaultValue !== undefined
                ? 'opacity-100'
                : 'pointer-events-none opacity-0'
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Luminous Optical Focus Ribbon — 44px touch height with safe side margins */}
      <div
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
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') target = value + step;
          else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') target = value - step;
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
            onChange(snapAndClamp(target));
          }
        }}
        className="relative flex h-11 cursor-ew-resize touch-none items-center overflow-hidden rounded-full border border-[var(--border-subtle)] bg-[var(--pill-bg)] px-4"
      >
        {/* Default Value Detent Dot */}
        {defaultValue !== undefined && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-white/75"
            style={{ left: `${defPct}%` }}
          />
        )}

        {/* Luminous Ticks Moving 1:1 With Finger */}
        <div
          aria-hidden="true"
          className="pointer-events-none flex w-full items-center justify-between will-change-transform"
          style={{ transform: `translate3d(${offsetPx.toFixed(1)}px, 0, 0)` }}
        >
          {DIAL_TICK_INDICES.map((i) => {
            const dist = Math.abs(i - 12);
            const h = Math.max(5, 20 - dist * 1.15);
            const op = Math.max(0.16, 0.9 - dist * 0.055);
            return (
              <span
                key={i}
                className="w-[2px] rounded-full"
                style={{
                  height: `${h.toFixed(0)}px`,
                  backgroundColor: dist < 2 ? 'var(--accent)' : 'var(--ink-1)',
                  opacity: op,
                }}
              />
            );
          })}
        </div>

        {/* Center Optical Needle */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-1.5 left-1/2 w-[2.5px] -translate-x-1/2 rounded-full bg-[var(--accent)]"
          style={{ boxShadow: '0 0 10px var(--accent)' }}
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
