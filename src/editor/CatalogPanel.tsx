import { ChevronLeft, Search, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { ChoiceChips, type ChoiceChipOption } from '../ui/primitives';
import { FadeThumbImg } from '../ui/FadeThumbImg';
import type { PanelVariant } from './ToolPanel';

export interface CatalogItem {
  id: string;
  label: string;
  /** Second line under the label (e.g. the effect category). */
  caption?: string;
  thumb?: string;
  selected: boolean;
  onSelect: () => void;
  /** Drawn over the bottom-right of the thumbnail (e.g. "tap again to adjust"). */
  badge?: ReactNode;
  /** A separate control over the top-right corner (e.g. the favourite star). */
  corner?: ReactNode;
}

interface CatalogPanelProps {
  variant: PanelVariant;
  /** Back button text: the name of the catalog ("Filmes", "Efeitos"). */
  title: string;
  onClose: () => void;
  searchPlaceholder: string;
  query: string;
  onQueryChange: (query: string) => void;
  /** Next to the search field (e.g. "Empilhar"). */
  headerAction?: ReactNode;
  /** One line under the header: the selected look's sheet, or the "new layer" banner. */
  info?: ReactNode;
  categoryLabel: string;
  categories: ChoiceChipOption[];
  category: string;
  onCategoryChange: (category: string) => void;
  items: CatalogItem[];
  emptyText: string;
  /** Desktop sidebar columns (mobile is always 3). */
  desktopColumns?: 2 | 3;
}

/**
 * The full catalog of looks, embedded in the tool panel (never over the photo) so every tap
 * can be judged on the photo right away. One base for Filmes and Efeitos: header with back
 * and search, category chips and a thumbnail grid.
 */
export function CatalogPanel({
  variant,
  title,
  onClose,
  searchPlaceholder,
  query,
  onQueryChange,
  headerAction,
  info,
  categoryLabel,
  categories,
  category,
  onCategoryChange,
  items,
  emptyText,
  desktopColumns = 3,
}: CatalogPanelProps) {
  const mobile = variant === 'mobile';

  return (
    <div className={`panel-enter flex flex-col motion-reduce:animate-none ${mobile ? 'h-full' : ''}`}>
      <div className={`flex shrink-0 flex-col gap-1.5 ${mobile ? 'px-3 pt-2' : ''}`}>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="-ml-1 flex min-h-[36px] shrink-0 items-center gap-1 rounded-[var(--radius-control)] pr-2 pl-1 text-[13px] font-semibold text-[var(--ink-1)] hover:bg-[var(--pill-bg)] [@media(pointer:coarse)]:min-h-[44px]"
          >
            <ChevronLeft className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            {title}
          </button>

          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-3)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              type="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="h-9 w-full rounded-[var(--radius-control)] bg-[var(--surface-2)] pr-9 pl-9 text-base text-[var(--ink-1)] placeholder:text-[var(--ink-3)] lg:text-[13px] [@media(pointer:coarse)]:h-11"
            />
            {query && (
              <button
                type="button"
                onClick={() => onQueryChange('')}
                aria-label="Limpar busca"
                className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-[var(--ink-2)] lg:h-8 lg:w-8"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {headerAction}
        </div>

        {info}

        {/* A search covers every category, so on the phone the chips step aside for the results. */}
        <div className={`dock-fade-right ${mobile ? '-mx-3' : '-mx-4'} ${mobile && query ? 'hidden' : ''}`}>
          <ChoiceChips
            label={categoryLabel}
            value={query ? '' : category}
            options={categories}
            onChange={(v) => {
              onQueryChange('');
              onCategoryChange(v);
            }}
            className={mobile ? 'px-3' : 'px-4'}
          />
        </div>
      </div>

      {items.length === 0 ? (
        <p className="px-4 py-6 text-center text-[13px] text-[var(--ink-3)]">{emptyText}</p>
      ) : (
        <div
          className={
            mobile
              ? 'studio-scroll mt-2 grid min-h-0 flex-1 grid-cols-3 content-start gap-x-2 gap-y-3 overflow-y-auto px-3 pb-3'
              : `mt-3 grid ${desktopColumns === 2 ? 'grid-cols-2 gap-x-2.5' : 'grid-cols-3 gap-x-2'} gap-y-3`
          }
        >
          {items.map((item, idx) => (
            <div
              key={item.id}
              style={idx < 6 ? { animationDelay: `${idx * 25}ms` } : undefined}
              className="panel-enter relative min-w-0 motion-reduce:animate-none"
            >
              <button
                type="button"
                onClick={item.onSelect}
                aria-pressed={item.selected}
                className="block w-full text-left transition-transform duration-[var(--dur-fast,160ms)] active:duration-[var(--dur-press,100ms)] active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100"
              >
                <span
                  className={`relative block aspect-square w-full overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface-2)] ${
                    item.selected ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--surface-1)]' : ''
                  }`}
                >
                  {item.thumb && <FadeThumbImg key={item.thumb} src={item.thumb} />}
                  {item.badge}
                </span>
                <span
                  className={`mt-1 block truncate text-xs ${
                    item.selected ? 'font-semibold text-[var(--ink-1)]' : 'text-[var(--ink-2)]'
                  }`}
                >
                  {item.label}
                </span>
                {item.caption && <span className="block truncate text-xs text-[var(--ink-3)]">{item.caption}</span>}
              </button>
              {item.corner}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
