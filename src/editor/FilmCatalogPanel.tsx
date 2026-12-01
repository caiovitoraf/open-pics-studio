import { Star } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { FILM_FAMILIES, FILM_STOCKS, filterFilmStocks, getFilmStockById } from '../effects/filmStocks';
import type { ThumbnailMap } from '../engine/ThumbnailGenerator';
import { getSelectedLayer, MAX_LAYERS, useEditorStore } from '../store/useEditorStore';
import type { FilmFamilyId } from '../types/editor';
import { toast } from '../ui/toast';
import { CatalogPanel, type CatalogItem } from './CatalogPanel';
import type { PanelVariant } from './ToolPanel';

interface FilmCatalogPanelProps {
  variant: PanelVariant;
  thumbnails: ThumbnailMap;
  onClose: () => void;
}

/** All 68 films. Stays open until "Voltar" so each tap is judged on the photo. */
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

  const items: CatalogItem[] = stocks.map((st) => {
    const fav = s.favoriteFilms.includes(st.id);
    return {
      id: st.id,
      label: st.shortName,
      thumb: thumbnails[`film:${st.id}`],
      selected: s.activeStock === st.id,
      onSelect: () => {
        if (st.id === s.activeStock) return;
        if (s.applyFilmLook(st.id) === 'limit') {
          toast(`A foto já tem ${MAX_LAYERS} camadas. Tire uma para empilhar outra.`);
        }
      },
      corner: (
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
      ),
    };
  });

  return (
    <CatalogPanel
      variant={variant}
      title="Filmes"
      onClose={onClose}
      searchPlaceholder="Buscar filme"
      query={query}
      onQueryChange={setQuery}
      info={
        activeStockDef && (
          <p className="truncate text-xs text-[var(--ink-2)]">
            <span className="font-semibold text-[var(--ink-1)]">{activeStockDef.shortName}</span>
            {' · '}
            {activeStockDef.era}
            {' · '}
            {activeStockDef.description}
          </p>
        )
      }
      categoryLabel="Família"
      categories={FILM_FAMILIES.map((f) => ({
        value: f.id,
        label: f.label,
        badge: <span className="font-mono-num text-xs opacity-60">{counts[f.id] ?? 0}</span>,
      }))}
      category={family}
      onCategoryChange={(v) => setFamily(v as FilmFamilyId)}
      items={items}
      emptyText={
        family === 'favorites' && !query
          ? 'Toque na estrela de um filme para guardá-lo aqui.'
          : 'Nenhum filme com esse nome.'
      }
    />
  );
}
