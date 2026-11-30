import { ChevronLeft, Search, Star, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { FILM_FAMILIES, FILM_STOCKS, filterFilmStocks, getFilmStockById } from '../effects/filmStocks';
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

function FadeThumbImg({ src }: { src: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      draggable={false}
      ref={(el) => {
        if (el?.complete && !loaded) setLoaded(true);
      }}
      onLoad={() => setLoaded(true)}
      className={`h-full w-full object-cover transition-opacity duration-150 motion-reduce:transition-none ${
        loaded ? 'opacity-100' : 'opacity-0'
      }`}
    />
  );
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

  const activeStockDef = s.activeStock && s.activeStock !== 'none' ? getFilmStockById(s.activeStock) : null;

  const apply = (id: (typeof stocks)[number]['id']) => {
    if (id === s.activeStock) return;
    const r = s.applyFilmLook(id);
    if (r === 'limit') toast(`A foto já tem ${MAX_LAYERS} camadas. Tire uma para empilhar outra.`);
  };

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
              className="h-9 w-full rounded-[var(--radius-control)] bg-[var(--surface-2)] pr-9 pl-9 text-base text-[var(--ink-1)] placeholder:text-[var(--ink-3)] lg:text-[13px] [@media(pointer:coarse)]:h-11"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Limpar busca"
                className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-[var(--ink-2)] lg:h-8 lg:w-8"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {activeStockDef && (
          <p className="truncate text-xs text-[var(--ink-2)]">
            <span className="font-semibold text-[var(--ink-1)]">{activeStockDef.shortName}</span>
            {' · '}
            {activeStockDef.era}
            {' · '}
            {activeStockDef.description}
          </p>
        )}

        <div
          role="radiogroup"
          aria-label="Família"
          className={`dock-scroll dock-fade-right flex gap-1.5 overflow-x-auto ${mobile ? '-mx-3 px-3' : ''} [@media(pointer:coarse)]:-my-1`}
        >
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
                className="flex h-9 shrink-0 items-center justify-center rounded-full [@media(pointer:coarse)]:h-11"
              >
                <span
                  className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-colors ${
                    sel
                      ? 'bg-[var(--accent)] text-[#111214]'
                      : 'bg-[var(--surface-2)] text-[var(--ink-2)] hover:text-[var(--ink-1)]'
                  }`}
                >
                  <span>{f.label}</span>
                  <span className={`font-mono-num text-xs ${sel ? 'text-[#111214]/80' : 'text-[var(--ink-3)]'}`}>
                    {counts[f.id] ?? 0}
                  </span>
                </span>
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
          {stocks.map((st, idx) => {
            const sel = s.activeStock === st.id;
            const fav = s.favoriteFilms.includes(st.id);
            const thumb = thumbnails[`film:${st.id}`];
            return (
              <div
                key={st.id}
                style={idx < 6 ? { animationDelay: `${idx * 25}ms` } : undefined}
                className="panel-enter relative min-w-0 motion-reduce:animate-none"
              >
                <button
                  type="button"
                  onClick={() => apply(st.id)}
                  aria-pressed={sel}
                  className="block w-full text-left transition-transform duration-[var(--dur-fast,160ms)] active:duration-[var(--dur-press,100ms)] active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100"
                >
                  <span
                    className={`block aspect-square w-full overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface-2)] ${
                      sel ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--surface-1)]' : ''
                    }`}
                  >
                    {thumb ? (
                      <FadeThumbImg key={thumb} src={thumb} />
                    ) : (
                      <span className="block h-full w-full bg-[var(--surface-2)]" />
                    )}
                  </span>
                  <span className={`mt-1 block truncate text-xs ${sel ? 'font-semibold text-[var(--ink-1)]' : 'text-[var(--ink-2)]'}`}>
                    {st.shortName}
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={fav}
                  aria-label={fav ? `Tirar ${st.shortName} dos favoritos` : `Favoritar ${st.shortName}`}
                  onClick={() => s.toggleFavoriteFilm(st.id)}
                  className="absolute top-0 right-0 flex min-h-[44px] min-w-[44px] items-start justify-end p-1.5"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--overlay-scrim)]">
                    <Star
                      className="h-3.5 w-3.5"
                      strokeWidth={1.75}
                      fill={fav ? 'var(--accent)' : 'none'}
                      color={fav ? 'var(--accent)' : 'var(--ink-1)'}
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
