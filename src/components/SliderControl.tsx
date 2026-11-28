import { RotateCcw } from 'lucide-react';
import { useId, useRef } from 'react';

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
  const decimals = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
  const formatted = `${Number(value).toFixed(decimals)}${unit}`;
  const isDirty = defaultValue !== undefined && Math.abs(value - defaultValue) > step * 0.5;

  // Commit undo snapshot only once per interaction (pointer drag OR keyboard arrow), never on idle clicks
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
        <span className="font-medium text-zinc-300">{label}</span>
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
              className="rounded p-1 text-zinc-500 transition hover:bg-white/10 hover:text-zinc-200"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
          <span className="font-mono-num min-w-[3.4rem] text-right text-[11px] text-zinc-400">
            {formatted}
          </span>
        </div>
      </div>
      <input
        type="range"
        aria-label={label}
        className="studio-range"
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
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1">
      <div>
        <span className="block text-xs font-medium text-zinc-200">{label}</span>
        {description && <span className="block text-[11px] text-zinc-500">{description}</span>}
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 cursor-pointer rounded border-white/20 bg-zinc-900"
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
      <label htmlFor={selectId} className="block text-xs font-medium text-zinc-300">
        {label}
      </label>
      <select
        id={selectId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-white/10 bg-[#18181f] px-2.5 py-2 text-xs text-zinc-100 outline-none transition focus:border-amber-500/60"
      >
        {options.map((opt) => (
          <option key={String(opt.value)} value={opt.value} className="bg-[#111116]">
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
    <div className="flex items-center justify-between gap-2 py-0.5">
      <span className="text-xs font-medium text-zinc-300">{label}</span>
      <div className="flex items-center gap-2">
        <span className="font-mono-num text-[11px] uppercase text-zinc-400">{value}</span>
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
          className="h-7 w-9 cursor-pointer rounded border border-white/15 bg-transparent p-0.5"
        />
      </div>
    </div>
  );
}
