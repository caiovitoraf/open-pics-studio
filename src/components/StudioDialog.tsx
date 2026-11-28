import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';

interface StudioDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
}

/**
 * Accessible flat 1px-hairline native <dialog> modal adhering to modern-web-guidance:
 * - showModal() top-layer + inert background + Esc/back dismissal
 * - closedby="any" with feature-detected pointer-bounds fallback
 */
export function StudioDialog({ open, onClose, title, subtitle, children }: StudioDialogProps) {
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
      <div className="shrink-0 flex items-start justify-between gap-4 border-b border-[var(--border-strong)] bg-[var(--surface-0)] px-4 py-3.5 sm:px-5">
        <div>
          <h2 id={titleId} className="text-sm font-semibold tracking-tight text-[var(--ink-1)] sm:text-base">
            {title}
          </h2>
          {subtitle && <p className="mt-0.5 text-xs text-[var(--ink-2)]">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Fechar janela"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-1)] text-[var(--ink-2)] transition hover:border-[var(--ink-1)] hover:text-[var(--ink-1)] lg:h-9 lg:w-9"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="studio-scroll min-h-0 flex-initial overflow-y-auto p-4 sm:p-5">
        {open ? children : null}
      </div>
    </dialog>
  );
}
