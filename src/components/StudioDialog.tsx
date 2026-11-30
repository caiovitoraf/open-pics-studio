import { X } from 'lucide-react';
import { useEffect, useId, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

interface StudioDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  footer?: ReactNode;
  children: ReactNode;
  /**
   * When false, Esc / Android back / tapping the backdrop do NOT close the dialog and the close
   * button is hidden. Use while a long task (e.g. an export) is running, so a stray tap can't cancel it.
   */
  dismissible?: boolean;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Accessible Kino Flux native <dialog> sheet/modal:
 * - showModal() top-layer + inert background + Esc/back dismissal
 * - closedby="any" with feature-detected pointer-bounds fallback
 * - Interactive mobile top grab handle with 1:1 drag-to-dismiss + velocity threshold
 * - Optional sticky footer with safe-area padding so primary mobile CTAs never scroll out of view
 */
export function StudioDialog({
  open,
  onClose,
  title,
  subtitle,
  footer,
  children,
  dismissible = true,
}: StudioDialogProps) {
  const dismissibleRef = useRef(dismissible);
  dismissibleRef.current = dismissible;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const closeTimerRef = useRef<number | null>(null);
  const dragRef = useRef<{
    startY: number;
    lastY: number;
    startTime: number;
    samples: { y: number; t: number }[];
  } | null>(null);
  const titleId = useId();

  const clearInlineMotion = (dialog: HTMLDialogElement) => {
    dialog.style.transform = '';
    dialog.style.opacity = '';
    dialog.style.transition = '';
    dialog.style.animation = '';
  };

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const finishClose = (dialog: HTMLDialogElement) => {
    clearCloseTimer();
    dialog.removeAttribute('data-closing');
    clearInlineMotion(dialog);
    if (dialog.open) {
      dialog.close();
    }
  };

  const requestClose = () => {
    const dialog = dialogRef.current;
    if (!dialog || !dialog.open || closeTimerRef.current !== null) return;
    if (prefersReducedMotion()) {
      finishClose(dialog);
      return;
    }
    dialog.setAttribute('data-closing', 'true');
    const onEnd = (ev: TransitionEvent) => {
      if (ev.target !== dialog) return;
      dialog.removeEventListener('transitionend', onEnd);
      finishClose(dialog);
    };
    dialog.addEventListener('transitionend', onEnd);
    closeTimerRef.current = window.setTimeout(() => {
      dialog.removeEventListener('transitionend', onEnd);
      finishClose(dialog);
    }, 180);
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      clearCloseTimer();
      dialog.removeAttribute('data-closing');
      clearInlineMotion(dialog);
      dialog.showModal();
    } else if (!open && dialog.open) {
      finishClose(dialog);
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      clearCloseTimer();
      dialog.removeAttribute('data-closing');
      clearInlineMotion(dialog);
      dialog.returnValue = '';
      onCloseRef.current();
    };
    dialog.addEventListener('close', handleClose);

    // Esc / Android back fire 'cancel' before closing: block it while not dismissible.
    const handleCancel = (e: Event) => {
      if (!dismissibleRef.current) e.preventDefault();
    };
    dialog.addEventListener('cancel', handleCancel);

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
        if (pressedOutside && isOutside(e) && dismissibleRef.current) {
          requestClose();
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
      clearCloseTimer();
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('cancel', handleCancel);
      cleanupFallback?.();
    };
  }, []);

  const handleGrabDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const dialog = dialogRef.current;
    if (!dialog || e.button !== 0 || closeTimerRef.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const now = performance.now();
    dialog.style.animation = 'none';
    dialog.style.transition = 'none';
    dragRef.current = {
      startY: e.clientY,
      lastY: e.clientY,
      startTime: now,
      samples: [{ y: e.clientY, t: now }],
    };
  };

  const handleGrabMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const dialog = dialogRef.current;
    if (!drag || !dialog) return;
    const now = performance.now();
    drag.lastY = e.clientY;
    drag.samples.push({ y: e.clientY, t: now });
    while (drag.samples.length > 2 && now - drag.samples[0].t > 120) {
      drag.samples.shift();
    }
    const rawDy = e.clientY - drag.startY;
    const dy = rawDy < 0 ? rawDy * 0.25 : dismissibleRef.current ? rawDy : rawDy * 0.25;
    dialog.style.transform = `translate3d(0, ${dy.toFixed(1)}px, 0)`;
  };

  const handleGrabEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const dialog = dialogRef.current;
    if (!drag || !dialog) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const now = performance.now();
    const dy = drag.lastY - drag.startY;
    const refSample = drag.samples[0] ?? { y: drag.startY, t: drag.startTime };
    const dt = Math.max(1, now - refSample.t);
    const vy = (drag.lastY - refSample.y) / dt;
    const reduced = prefersReducedMotion();

    if (dismissibleRef.current && (dy > 96 || vy > 0.11)) {
      if (reduced) {
        finishClose(dialog);
        return;
      }
      dialog.style.transition = 'transform var(--dur-base) var(--ease-out), opacity var(--dur-base) var(--ease-out)';
      dialog.style.transform = 'translate3d(0, 100%, 0)';
      dialog.style.opacity = '0.92';
      const onEnd = (ev: TransitionEvent) => {
        if (ev.target !== dialog || ev.propertyName !== 'transform') return;
        dialog.removeEventListener('transitionend', onEnd);
        finishClose(dialog);
      };
      dialog.addEventListener('transitionend', onEnd);
      closeTimerRef.current = window.setTimeout(() => {
        dialog.removeEventListener('transitionend', onEnd);
        finishClose(dialog);
      }, 180);
      return;
    }

    dialog.style.transition = reduced ? 'none' : 'transform var(--dur-base) var(--ease-out)';
    dialog.style.transform = 'translate3d(0, 0, 0)';
    if (!reduced) {
      const onReset = (ev: TransitionEvent) => {
        if (ev.target !== dialog || ev.propertyName !== 'transform') return;
        dialog.removeEventListener('transitionend', onReset);
        dialog.style.transition = '';
      };
      dialog.addEventListener('transitionend', onReset);
    } else {
      dialog.style.transition = '';
    }
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: dismissible ? 'any' : 'none' } as Record<string, string>)}
      aria-labelledby={titleId}
      className="studio-dialog"
    >
      {/* Mobile sheet interactive drag-to-dismiss handle */}
      <div
        onPointerDown={handleGrabDown}
        onPointerMove={handleGrabMove}
        onPointerUp={handleGrabEnd}
        onPointerCancel={handleGrabEnd}
        className="flex shrink-0 cursor-grab touch-none justify-center pt-3 pb-1.5 select-none active:cursor-grabbing sm:hidden"
        aria-hidden="true"
      >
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
          onClick={requestClose}
          aria-label="Fechar janela"
          disabled={!dismissible}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--pill-bg)] text-[var(--ink-2)] transition-transform hover:text-[var(--ink-1)] active:scale-[0.96] lg:h-9 lg:w-9 ${
            dismissible ? '' : 'invisible'
          }`}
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
