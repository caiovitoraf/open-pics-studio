import { ChevronLeft, Search, Star, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { FILM_FAMILIES, FILM_STOCKS, filterFilmStocks } from '../effects/filmStocks';
import type { ThumbnailMap } from '../engine/ThumbnailGenerator';
import { getSelectedLayer, MAX_LAYERS, useEditorStore } from '../store/useEditorStore';
import type { FilmFamilyId } from '../types/editor';
import { toast } from '../ui/toast';
import type { PanelVariant } from './ToolPanel';

interface FilmCatalogPanelProps {
  variant: PanelVariant;
  thumbnails: ThumbnailMap;
  onClose: () => void;
}

/**
 * All 68 films, embedded in the tool panel (never over the photo), so every tap
 * can be judged on the photo right away. Stays open until "Voltar".
 */
export function FilmCatalogPanel({ variant, thumbnails, onClose }: FilmCatalogPanelProps) {
  const s = useEditorStore(
    useShallow((st) => ({
      favoriteFilms: st.favoriteFilms,
      toggleFavoriteFilm: st.toggleFavoriteFilm,
      applyFilmLook: st.applyFilmLook,
      activeStock: (() => {
        const l = getSelectedLayer(st.recipe.layers, st.selectedLayerId);
        return l?.kind === 'film' && l.film ? l.film.stock : null;
      })(),
    }))
  );
  const [family, setFamily] = useState<FilmFamilyId>('all');
  const [query, setQuery] = useState('');

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: FILM_STOCKS.length - 1, favorites: s.favoriteFilms.length };
    for (const st of FILM_STOCKS) if (st.id !== 'none') c[st.family] = (c[st.family] ?? 0) + 1;
    return c;
  }, [s.favoriteFilms.length]);

  const stocks = useMemo(
    () => filterFilmStocks(family, s.favoriteFilms, false, query),
    [family, s.favoriteFilms, query]
  );

  const apply = (id: (typeof stocks)[number]['id']) => {
    if (id === s.activeStock) return;
    const r = s.applyFilmLook(id);
    if (r === 'limit') toast(`A foto já tem ${MAX_LAYERS} camadas. Tire uma para empilhar outra.`);
  };

  const mobile = variant === 'mobile';

  return (
    <div className={`flex flex-col ${mobile ? 'h-full' : ''}`}>
      <div className={`flex shrink-0 flex-col gap-2 ${mobile ? 'px-3 pt-2' : ''}`}>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="-ml-1 flex h-9 shrink-0 items-center gap-1 rounded-[var(--radius-control)] pr-2 pl-1 text-[13px] font-semibold text-[var(--ink-1)] hover:bg-[var(--pill-bg)]"
          >
            <ChevronLeft className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            Filmes
          </button>
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-3)]" strokeWidth={1.75} aria-hidden="true" />
            <input
              type="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              placeholder="Buscar filme"
              aria-label="Buscar filme"
              className="h-9 w-full rounded-[var(--radius-control)] bg-[var(--surface-2)] pr-9 pl-9 text-base text-[var(--ink-1)] placeholder:text-[var(--ink-3)] lg:text-[13px]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Limpar busca"
                className="absolute top-1/2 right-0.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center text-[var(--ink-2)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        <div role="radiogroup" aria-label="Família" className={`dock-scroll flex gap-1.5 overflow-x-auto ${mobile ? '-mx-3 px-3' : ''}`}>
          {FILM_FAMILIES.map((f) => {
            const sel = !query && family === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={sel}
                onClick={() => {
                  setQuery('');
                  setFamily(f.id);
                }}
                className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-colors ${
                  sel ? 'bg-[var(--ink-1)] text-[var(--surface-0)]' : 'bg-[var(--surface-2)] text-[var(--ink-2)] hover:text-[var(--ink-1)]'
                }`}
              >
                {f.label}
                <span className="font-mono-num text-xs opacity-60">{counts[f.id] ?? 0}</span>
              </button>
            );
          })}
        </div>
      </div>

      {stocks.length === 0 ? (
        <p className="px-4 py-6 text-center text-[13px] text-[var(--ink-3)]">
          {family === 'favorites' && !query ? 'Toque na estrela de um filme para guardá-lo aqui.' : 'Nenhum filme com esse nome.'}
        </p>
      ) : (
        <div
          className={
            mobile
              ? 'studio-scroll mt-2 grid min-h-0 flex-1 grid-cols-3 content-start gap-x-2 gap-y-3 overflow-y-auto px-3 pb-3'
              : 'mt-3 grid grid-cols-3 gap-x-2 gap-y-3'
          }
        >
          {stocks.map((st) => {
            const sel = s.activeStock === st.id;
            const fav = s.favoriteFilms.includes(st.id);
            const thumb = thumbnails[`film:${st.id}`];
            return (
              <div key={st.id} className="relative min-w-0">
                <button type="button" onClick={() => apply(st.id)} aria-pressed={sel} className="block w-full text-left">
                  <span
                    className={`block aspect-square w-full overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface-2)] ${
                      sel ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--surface-1)]' : ''
                    }`}
                  >
                    {thumb ? (
                      <img src={thumb} alt="" loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <span
                        className="block h-full w-full"
                        style={{ background: `linear-gradient(135deg, ${st.swatch[0]}, ${st.swatch[1]} 60%, ${st.swatch[2]})` }}
                      />
                    )}
                  </span>
                  <span className={`mt-1 block truncate text-xs ${sel ? 'font-semibold text-[var(--ink-1)]' : 'text-[var(--ink-2)]'}`}>
                    {st.name}
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={fav}
                  aria-label={fav ? `Tirar ${st.name} dos favoritos` : `Favoritar ${st.name}`}
                  onClick={() => s.toggleFavoriteFilm(st.id)}
                  className="absolute top-0 right-0 flex h-9 w-9 items-center justify-center"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black/55">
                    <Star
                      className="h-3.5 w-3.5"
                      strokeWidth={1.75}
                      fill={fav ? 'var(--accent)' : 'none'}
                      color={fav ? 'var(--accent)' : '#f4f4f5'}
                      aria-hidden="true"
                    />
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
