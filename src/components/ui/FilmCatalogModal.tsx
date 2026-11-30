import { Search, Star, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { FILM_FAMILIES, FILM_STOCKS, filterFilmStocks } from '../../effects/filmStocks';
import type { ThumbnailMap } from '../../engine/ThumbnailGenerator';
import { useEditorStore } from '../../store/useEditorStore';
import type { FilmFamilyId, FilmStockId } from '../../types/editor';
import { StudioDialog } from '../StudioDialog';

interface FilmCatalogModalProps {
  open: boolean;
  onClose: () => void;
  activeStockId: FilmStockId | null;
  thumbnails: ThumbnailMap;
  onSelectStock: (stockId: FilmStockId) => void;
}

/**
 * Kino Flux 2-column 35mm Film Catalog Sheet (all 68 emulsions).
 * Uses a 16px search input (prevents iOS Safari auto-zoom), family chips with live counts,
 * full era & description metadata, emulsion swatch strips, and 44x44px favorite toggles.
 */
export function FilmCatalogModal({
  open,
  onClose,
  activeStockId,
  thumbnails,
  onSelectStock,
}: FilmCatalogModalProps) {
  const favoriteFilms = useEditorStore((s) => s.favoriteFilms);
  const toggleFavoriteFilm = useEditorStore((s) => s.toggleFavoriteFilm);

  const [family, setFamily] = useState<FilmFamilyId>('all');
  const [query, setQuery] = useState('');

  const favoriteSet = useMemo(() => new Set<FilmStockId>(favoriteFilms), [favoriteFilms]);

  const familyCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: FILM_STOCKS.length - 1,
      favorites: favoriteFilms.length,
    };
    for (const s of FILM_STOCKS) {
      if (s.id === 'none') continue;
      counts[s.family] = (counts[s.family] ?? 0) + 1;
    }
    return counts;
  }, [favoriteFilms.length]);

  const stocks = useMemo(
    () => filterFilmStocks(family, favoriteFilms, false, query),
    [family, favoriteFilms, query]
  );

  return (
    <StudioDialog
      open={open}
      onClose={onClose}
      title="Películas 35mm"
      subtitle="68 emulsões analógicas, cinema, slide e lo-fi processadas na GPU"
    >
      <div className="space-y-3.5">
        {/* 16px Search Input (zero iOS Safari auto-zoom!) */}
        <div className="relative flex items-center">
          <Search
            className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--ink-3)]"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <input
            type="search"
            enterKeyHint="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
            }}
            placeholder="Buscar Portra, CineStill, Fuji, P&B, IR..."
            aria-label="Buscar entre 68 películas 35mm"
            className="min-h-[44px] w-full rounded-full border border-[var(--border-strong)] bg-[var(--surface-2)] pr-11 pl-10 text-base text-[var(--ink-1)] placeholder:text-[var(--ink-3)] focus:border-[var(--accent)] lg:text-sm"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpar busca"
              className="absolute right-1 flex h-10 w-10 items-center justify-center rounded-full text-[var(--ink-2)] hover:text-[var(--ink-1)]"
            >
              <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Family Chips with Counts */}
        <div className="dock-scroll dock-fade-right -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-0.5">
          {FILM_FAMILIES.map((f) => {
            const sel = !query && family === f.id;
            const count = familyCounts[f.id] ?? 0;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={sel}
                onClick={() => {
                  setQuery('');
                  setFamily(f.id);
                }}
                className={`flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition active:scale-95 lg:min-h-[36px] ${
                  sel
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--pill-bg)] text-[var(--ink-2)] hover:text-[var(--ink-1)]'
                }`}
              >
                <span>{f.label}</span>
                <span className="font-mono-num text-[11px] opacity-70">{count}</span>
              </button>
            );
          })}
        </div>

        {/* 2-Column Emulsion Grid */}
        {stocks.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)] px-4 py-8 text-center">
            <p className="text-sm font-medium text-[var(--ink-1)]">
              {family === 'favorites'
                ? 'Nenhuma película favoritada ainda'
                : 'Nenhuma película encontrada para essa busca'}
            </p>
            <p className="mt-1 text-xs text-[var(--ink-3)]">
              {family === 'favorites'
                ? 'Toque na estrela em qualquer película para montar sua seleção rápida.'
                : 'Tente termos como Portra, 800T, Tri-X, Velvia ou CCD.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {stocks.map((stock) => {
              const isSelected = activeStockId === stock.id;
              const isFav = favoriteSet.has(stock.id);
              const thumb = thumbnails[`film:${stock.id}`];

              return (
                <div
                  key={stock.id}
                  className={`group relative flex flex-col overflow-hidden rounded-2xl border transition ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-2)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectStock(stock.id);
                      onClose();
                    }}
                    className="flex flex-1 flex-col text-left"
                  >
                    {/* Preview + Emulsion Color Swatch Bar */}
                    <div className="relative h-24 w-full overflow-hidden bg-[var(--surface-0)]">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div
                          className="h-full w-full"
                          style={{
                            background: `linear-gradient(135deg, ${stock.swatch[0]}, ${stock.swatch[1]} 60%, ${stock.swatch[2]})`,
                          }}
                        />
                      )}
                      {/* Subtle 3-band emulsion signature at bottom of preview */}
                      <div className="absolute inset-x-0 bottom-0 flex h-[3px]" aria-hidden="true">
                        <span className="flex-1" style={{ background: stock.swatch[0] }} />
                        <span className="flex-1" style={{ background: stock.swatch[1] }} />
                        <span className="flex-1" style={{ background: stock.swatch[2] }} />
                      </div>
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-2.5">
                      <div>
                        <div
                          className={`truncate text-xs font-bold ${
                            isSelected ? 'text-[var(--accent)]' : 'text-[var(--ink-1)]'
                          }`}
                        >
                          {stock.name}
                        </div>
                        <div className="font-mono-num mt-0.5 truncate text-[11px] text-[var(--ink-3)]">
                          {stock.era}
                        </div>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-[var(--ink-2)]">
                        {stock.description}
                      </p>
                    </div>
                  </button>

                  {/* 44x44px Favorite Button */}
                  <button
                    type="button"
                    aria-pressed={isFav}
                    aria-label={isFav ? `Remover ${stock.name} dos favoritos` : `Favoritar ${stock.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavoriteFilm(stock.id);
                    }}
                    className="absolute top-1 right-1 flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-[var(--ink-2)] backdrop-blur-sm transition hover:bg-black/75 active:scale-90 lg:h-9 lg:w-9"
                  >
                    <Star
                      className="h-4 w-4"
                      strokeWidth={1.5}
                      fill={isFav ? 'var(--accent)' : 'none'}
                      color={isFav ? 'var(--accent)' : 'currentColor'}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </StudioDialog>
  );
}
