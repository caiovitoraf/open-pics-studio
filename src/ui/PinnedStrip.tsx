import { forwardRef, type ReactNode } from 'react';

interface PinnedStripProps {
  /** Stays put at the start (Voltar, Ver todos, Importar…); the rest scrolls past it. */
  lead?: ReactNode;
  children: ReactNode;
  /** Gap between the scrolling items. */
  gap?: 'gap-1' | 'gap-2';
  /** Horizontal inset of the strip edges, matching the panel padding. */
  inset?: 'px-2' | 'px-3';
  className?: string;
}

/**
 * Horizontal strip with an optional pinned first item. The scrolling items fade out under the
 * pinned one (same edge mask as the right side — no blur, see DESIGN.md), so "Voltar" or
 * "Ver todos" is always one tap away, wherever the strip is scrolled.
 */
export const PinnedStrip = forwardRef<HTMLDivElement, PinnedStripProps>(function PinnedStrip(
  { lead, children, gap = 'gap-1', inset = 'px-2', className = '' },
  ref
) {
  const startPad = inset === 'px-2' ? 'pl-2' : 'pl-3';
  const endPad = inset === 'px-2' ? 'pr-2' : 'pr-3';
  return (
    <div className={`flex min-h-0 flex-1 items-start ${className}`}>
      {lead && <div className={`shrink-0 pt-1 ${startPad}`}>{lead}</div>}
      <div
        ref={ref}
        className={`dock-scroll flex min-h-0 flex-1 items-start ${gap} overflow-x-auto pt-1 ${endPad} ${
          lead ? 'dock-fade-x pl-3' : `dock-fade-right ${startPad}`
        }`}
      >
        {children}
      </div>
    </div>
  );
});
