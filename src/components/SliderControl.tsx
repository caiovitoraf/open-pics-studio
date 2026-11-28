import { RotateCcw } from 'lucide-react';
import { useId, useRef, type PointerEvent as ReactPointerEvent } from 'react';

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  defaultValue?: number;
  onStartDrag?: () => void;
  onChange: (value: number) => void;
}

export function formatParamValue(value: number, step: number, unit = ''): string {
  const decimals = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
  return `${Number(value).toFixed(decimals)}${unit}`;
}

export function SliderRow({
  label,
  value,
  min,
  max,
  step = 0.01,
  unit = '',
  defaultValue,
  onStartDrag,
  onChange,
}: SliderRowProps) {
  const formatted = formatParamValue(value, step, unit);
  const isDirty = defaultValue !== undefined && Math.abs(value - defaultValue) > step * 0.5;
  const pct = max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0;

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
              className="flex h-6 w-6 items-center justify-center rounded-[2px] border border-[var(--border-subtle)] text-[var(--ink-3)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-1)]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
          <span
            className={`font-mono-num min-w-[3.7rem] text-right text-[11px] ${
              isDirty ? 'font-semibold text-[var(--accent)]' : 'text-[var(--ink-2)]'
            }`}
          >
            {formatted}
          </span>
        </div>
      </div>

      <div className="relative flex items-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-0 h-[2px] -translate-y-1/2 bg-[var(--accent)] opacity-75"
          style={{ width: `${pct}%` }}
        />
        <input
          type="range"
          aria-label={label}
          className="studio-range relative z-10"
          min={min}
          max={max}
          step={step}
          value={value}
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
  onStartDrag?: () => void;
  onChange: (value: number) => void;
}

/**
 * Mechanical horizontal scrubbable tick-ruler dial (MBL Grid Deck signature interaction).
 * Supports pointer drag scrubbing, double-tap to reset, and full keyboard slider navigation.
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
  onStartDrag,
  onChange,
}: TickDialProps) {
  const dragRef = useRef<{ startX: number; startVal: number; committed: boolean; moved: boolean } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number }>({ time: 0, x: 0 });
  const keyCommittedRef = useRef(false);
  const formatted = formatParamValue(value, step, unit);
  const span = Math.max(step, max - min);
  const pct = Math.min(100, Math.max(0, ((value - min) / span) * 100));
  const offsetPx = ((pct - 50) / 50) * -80;
  const isDirty = defaultValue !== undefined && Math.abs(value - defaultValue) > step * 0.5;

  const snapAndClamp = (raw: number) => {
    const snapped = Math.round((raw - min) / step) * step + min;
    const clamped = Math.min(max, Math.max(min, snapped));
    const decimals = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
    return Number(clamped.toFixed(decimals));
  };

  const prevVal = snapAndClamp(value - step * 3);
  const nextVal = snapAndClamp(value + step * 3);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startX: e.clientX, startVal: value, committed: false, moved: false };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) > 4) drag.moved = true;
    // Responsive feel across fine and wide ranges (~200px full sweep)
    const next = snapAndClamp(drag.startVal + (dx / 200) * span);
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
    // Explicit double-tap detection so mobile touchscreens reliably reset even with touch-none + pointer capture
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

  return (
    <div className="w-full bg-[var(--surface-1)] select-none">
      <div className="flex items-center justify-between gap-2 px-3 pt-2 pb-1">
        <div className="flex min-w-0 items-center gap-2">
          {code && (
            <span className="font-mono-num shrink-0 border border-[var(--border-strong)] px-1 py-0.5 text-[9px] font-semibold tracking-wider text-[var(--ink-3)] uppercase">
              {code}
            </span>
          )}
          <span className="truncate text-xs font-medium text-[var(--ink-1)]">{label}</span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="font-mono-num hidden text-[10px] text-[var(--ink-3)] sm:inline">
            {formatParamValue(prevVal, step, '')}
          </span>
          <span className="font-mono-num border border-[var(--accent-border)] bg-[var(--accent-soft)] px-1.5 py-0.5 text-xs font-semibold text-[var(--accent)]">
            {formatted}
          </span>
          <span className="font-mono-num hidden text-[10px] text-[var(--ink-3)] sm:inline">
            {formatParamValue(nextVal, step, '')}
          </span>
          {isDirty && defaultValue !== undefined && (
            <button
              type="button"
              onClick={() => {
                onStartDrag?.();
                onChange(defaultValue);
              }}
              aria-label={`Resetar ${label}`}
              title={`Resetar ${label}`}
              className="flex h-9 w-9 items-center justify-center rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-2)] text-[var(--ink-2)] transition hover:text-[var(--ink-1)] lg:h-7 lg:w-7"
            >
              <RotateCcw className="h-3.5 w-3.5 lg:h-3 lg:w-3" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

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
        className="relative mx-3 mb-2 h-11 cursor-ew-resize touch-none overflow-hidden border-t border-b border-[var(--border-subtle)] bg-[var(--surface-0)] lg:h-9"
      >
        <div
          aria-hidden="true"
          className="tick-ruler-track pointer-events-none absolute inset-y-0 -right-24 -left-24 will-change-transform"
          style={{ transform: `translate3d(${offsetPx.toFixed(1)}px, 0, 0)` }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-[2px] -translate-x-1/2 bg-[var(--accent)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-7 bg-gradient-to-r from-black to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-black to-transparent"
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
    <label className="flex min-h-[36px] cursor-pointer items-center justify-between gap-3 py-1">
      <div className="min-w-0">
        <span className="block text-xs font-medium text-[var(--ink-1)]">{label}</span>
        {description && (
          <span className="block text-[11px] text-[var(--ink-3)]">{description}</span>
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
    <div className="flex min-h-[36px] items-center justify-between gap-2 py-0.5">
      <span className="text-xs font-medium text-[var(--ink-2)]">{label}</span>
      <div className="flex items-center gap-2">
        <span className="font-mono-num text-[11px] text-[var(--ink-2)] uppercase">{value}</span>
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
          className="h-7 w-9 cursor-pointer rounded-[2px] border border-[var(--border-strong)] bg-black p-0.5"
        />
      </div>
    </div>
  );
}
