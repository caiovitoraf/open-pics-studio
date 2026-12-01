/**
 * Shared UI primitives (CMP-08). Screens compose these instead of hand-writing
 * selection/pill classes, so every control of the same type looks and behaves the same.
 */
import { SlidersHorizontal, type LucideIcon } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md';

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-[var(--accent)] text-[var(--accent-ink)] hover:brightness-105 active:brightness-95',
  secondary: 'bg-[var(--surface-3)] text-[var(--ink-1)] [@media(hover:hover)]:hover:brightness-110',
  ghost: 'bg-transparent text-[var(--ink-1)] hover:bg-[var(--pill-bg)]',
  danger: 'bg-[var(--danger-soft)] text-[var(--danger-tone)] hover:brightness-110',
};

const SIZE: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-[13px] [@media(pointer:coarse)]:min-h-[44px]',
  md: 'h-11 px-4 text-[15px]',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  block?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon: Icon, block, className = '', children, type = 'button', ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      className={`inline-flex select-none touch-manipulation items-center justify-center gap-2 rounded-[var(--radius-control)] font-semibold transition-[filter,background-color] disabled:pointer-events-none disabled:opacity-40 ${VARIANT[variant]} ${SIZE[size]} ${block ? 'w-full min-w-0 shrink' : 'shrink-0'} ${className}`}
      {...rest}
    >
      {Icon && <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />}
      {children}
    </button>
  );
});

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  size?: 'sm' | 'md';
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon: Icon, label, active, size = 'md', className = '', type = 'button', ...rest },
  ref
) {
  const box = size === 'md' ? 'h-11 w-11' : 'h-9 w-9 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11';
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex shrink-0 select-none touch-manipulation items-center justify-center rounded-full transition-colors disabled:pointer-events-none disabled:opacity-30 ${box} ${
        active ? 'bg-[var(--surface-3)] text-[var(--ink-1)]' : 'text-[var(--ink-2)] hover:bg-[var(--pill-bg)] hover:text-[var(--ink-1)]'
      } ${className}`}
      {...rest}
    >
      <Icon className={size === 'md' ? 'h-[22px] w-[22px]' : 'h-[18px] w-[18px]'} strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
});

interface SegmentedProps<T extends string> {
  value: T;
  options: { value: T; label: ReactNode; ariaLabel?: string }[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
  /** Segments share the width by content (short ones like ★ take less) instead of equally. */
  fit?: boolean;
}

/** One track, inner segments. Used for small exclusive choices that fit the width. */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  label,
  className = '',
  fit = false,
}: SegmentedProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex rounded-[var(--radius-control)] bg-[var(--surface-2)] p-1 ${className}`}>
      {options.map((o) => {
        const sel = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={sel}
            aria-label={o.ariaLabel}
            onClick={() => onChange(o.value)}
            className={`flex h-8 min-w-0 ${fit ? 'flex-auto' : 'flex-1'} select-none touch-manipulation items-center justify-center rounded-[9px] [@media(pointer:coarse)]:-my-1.5 [@media(pointer:coarse)]:h-11`}
          >
            <span
              className={`flex h-8 w-full min-w-0 items-center justify-center gap-1 truncate rounded-[9px] px-2 text-[13px] font-semibold transition-colors ${
                sel ? 'bg-[var(--surface-3)] text-[var(--ink-1)]' : 'text-[var(--ink-2)] hover:text-[var(--ink-1)]'
              }`}
            >
              {o.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export interface ChoiceChipOption {
  value: string;
  label: string;
  /** Small colour dot before the label (e.g. HSL bands, curve channels). */
  color?: string;
  /** Trailing content: a count, a "changed" dot… */
  badge?: ReactNode;
}

interface ChoiceChipsProps {
  value: string;
  options: ChoiceChipOption[];
  onChange: (value: string) => void;
  label: string;
  /** `sm` fits the 184 px mobile panel next to other rows. */
  size?: 'sm' | 'md';
  /** Wrap onto several lines instead of scrolling sideways (desktop sidebar). */
  wrap?: boolean;
  /** Replaces the default horizontal padding of the row (`px-4`). */
  className?: string;
}

// Touch: the hit area grows past the pill and the row pulls it back with -my-1, so the
// row keeps its visual height (an overflow-x row would clip a bigger negative margin).
const CHIP_SIZE = {
  sm: { pill: 'h-7 px-3 text-xs', hit: 'h-7 [@media(pointer:coarse)]:h-9' },
  md: { pill: 'h-9 px-3.5 text-[13px]', hit: 'h-9 [@media(pointer:coarse)]:h-11' },
} as const;

/** Exclusive chips: the one place where pill shape is right. Every chip row uses this. */
export function ChoiceChips({ value, options, onChange, label, size = 'md', wrap = false, className }: ChoiceChipsProps) {
  const sz = CHIP_SIZE[size];
  const layout = wrap
    ? 'flex flex-wrap gap-1.5'
    : 'dock-scroll flex items-center gap-1.5 overflow-x-auto [@media(pointer:coarse)]:-my-1';
  return (
    <div role="radiogroup" aria-label={label} className={`${layout} ${className ?? 'px-4'}`}>
      {options.map((o) => {
        const sel = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={sel}
            onClick={() => onChange(o.value)}
            className={`flex ${sz.hit} shrink-0 select-none touch-manipulation items-center justify-center rounded-full`}
          >
            <span
              className={`flex ${sz.pill} items-center gap-1.5 rounded-full font-semibold transition-colors ${
                sel ? 'bg-[var(--ink-1)] text-[var(--surface-0)]' : 'bg-[var(--surface-2)] text-[var(--ink-2)] hover:text-[var(--ink-1)]'
              }`}
            >
              {o.color && (
                <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: o.color }} />
              )}
              <span>{o.label}</span>
              {o.badge}
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface ToolButtonProps {
  icon: LucideIcon;
  label: string;
  selected?: boolean;
  dirty?: boolean;
  danger?: boolean;
  hasChildren?: boolean;
  onClick: () => void;
}

/** Icon-in-circle + full word below. Ring = selected; dot = value differs from default. */
export function ToolButton({ icon: Icon, label, selected, dirty, danger, hasChildren, onClick }: ToolButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      aria-label={dirty ? `${label}, alterado` : hasChildren ? `${label}, tem opções` : label}
      className="flex w-[72px] shrink-0 select-none touch-manipulation flex-col items-center gap-1 pt-1 transition-transform duration-[var(--dur-fast,100ms)] active:scale-[0.96]"
    >
      <span
        className={`relative flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
          selected
            ? 'bg-[var(--surface-3)] text-[var(--ink-1)] ring-2 ring-[var(--accent)]'
            : danger
              ? 'bg-[var(--surface-2)] text-[var(--danger-tone)]'
              : 'bg-[var(--surface-2)] text-[var(--ink-2)]'
        }`}
      >
        <Icon className="h-[22px] w-[22px]" strokeWidth={1.75} aria-hidden="true" />
        {dirty && (
          <span aria-hidden="true" className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--surface-1)] bg-[var(--accent)]" />
        )}
        {hasChildren && (
          <span
            aria-hidden="true"
            className="absolute -right-1 -bottom-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[var(--surface-1)] bg-[var(--surface-3)] text-[var(--ink-1)]"
          >
            <SlidersHorizontal className="h-2.5 w-2.5" strokeWidth={2.4} />
          </span>
        )}
      </span>
      <span
        className={`line-clamp-2 w-full text-center text-xs leading-[14px] ${
          selected ? 'font-semibold text-[var(--ink-1)]' : danger ? 'text-[var(--danger-tone)]' : 'text-[var(--ink-2)]'
        }`}
      >
        {label}
      </span>
    </button>
  );
}
