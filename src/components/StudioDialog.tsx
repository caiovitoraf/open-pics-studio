import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';

interface StudioDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * Accessible Kino Flux native <dialog> sheet/modal:
 * - showModal() top-layer + inert background + Esc/back dismissal
 * - closedby="any" with feature-detected pointer-bounds fallback
 * - Optional sticky footer with safe-area padding so primary mobile CTAs never scroll out of view
 */
export function StudioDialog({
  open,
  onClose,
  title,
  subtitle,
  footer,
  children,
}: StudioDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onCloseRef.current();
    };
    dialog.addEventListener('close', handleClose);

    let cleanupFallback: (() => void) | undefined;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      cleanupFallback = () => {
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      cleanupFallback?.();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby={titleId}
      className="studio-dialog"
    >
      {/* Mobile sheet handle indicator */}
      <div className="flex shrink-0 justify-center pt-2.5 sm:hidden" aria-hidden="true">
        <span className="h-1 w-10 rounded-full bg-white/20" />
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5 sm:py-4">
        <div className="min-w-0">
          <h2 id={titleId} className="truncate text-base font-bold tracking-tight text-[var(--ink-1)]">
            {title}
          </h2>
          {subtitle && <p className="mt-0.5 truncate text-xs text-[var(--ink-2)]">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Fechar janela"
          className="kino-pill flex h-11 w-11 shrink-0 items-center justify-center text-[var(--ink-2)] hover:text-[var(--ink-1)] lg:h-9 lg:w-9"
        >
          <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      <div className="studio-scroll min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
        {open ? children : null}
      </div>

      {open && footer && (
        <div className="pb-safe shrink-0 border-t border-[var(--border-subtle)] bg-[var(--surface-1)] px-4 pt-3 sm:px-5">
          {footer}
        </div>
      )}
    </dialog>
  );
}
