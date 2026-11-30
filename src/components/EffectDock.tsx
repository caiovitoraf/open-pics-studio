import { Grid2x2, Layers, Plus, Search, Star, X } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { FILM_FAMILIES, FILM_STOCKS, filterFilmStocks } from '../effects/filmStocks';
import { EFFECTS, getEffectById, getLayerDisplayName } from '../effects/registry';
import type { ThumbnailMap } from '../engine/ThumbnailGenerator';
import { MAX_LAYERS, useEditorStore } from '../store/useEditorStore';
import { switchToSingleModeSafely } from '../store/modeGuards';
import type { EffectCategory, EffectId, FilmStockId } from '../types/editor';
import { FilmCatalogModal } from './ui/FilmCatalogModal';

interface EffectDockProps {
  thumbnails: ThumbnailMap;
  onToast: (msg: string) => void;
}

const CATEGORIES: { id: EffectCategory; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'film', label: '35MM (68)' },
  { id: 'glitch', label: 'Glitch' },
  { id: 'retro', label: 'Retrô' },
  { id: 'geometry', label: 'Geometria' },
  { id: 'tactile', label: 'Tátil' },
];

export const EffectDock = memo(function EffectDock({ thumbnails, onToast }: EffectDockProps) {
  const {
    layers,
    studioMode,
    addLayerArmed,
    pendingLayer,
    activeCategory,
    activeFilmFamily,
    favoriteFilms,
    setStudioMode,
    setAddLayerArmed,
    setActiveCategory,
    setActiveFilmFamily,
    toggleFavoriteFilm,
    selectEffectFromDock,
    selectFilmFromDock,
    confirmPendingLayer,
    clearPendingLayer,
    clearLayers,
  } = useEditorStore(
    useShallow((s) => ({
      layers: s.recipe.layers,
      studioMode: s.studioMode,
      addLayerArmed: s.addLayerArmed,
      pendingLayer: s.pendingLayer,
      activeCategory: s.activeCategory,
      activeFilmFamily: s.activeFilmFamily,
      favoriteFilms: s.favoriteFilms,
      setStudioMode: s.setStudioMode,
      setAddLayerArmed: s.setAddLayerArmed,
      setActiveCategory: s.setActiveCategory,
      setActiveFilmFamily: s.setActiveFilmFamily,
      toggleFavoriteFilm: s.toggleFavoriteFilm,
      selectEffectFromDock: s.selectEffectFromDock,
      selectFilmFromDock: s.selectFilmFromDock,
      confirmPendingLayer: s.confirmPendingLayer,
      clearPendingLayer: s.clearPendingLayer,
      clearLayers: s.clearLayers,
    }))
  );

  const [filmSearch, setFilmSearch] = useState('');
  const [catalogOpen, setCatalogOpen] = useState(false);

  const favoriteFilmSet = useMemo(() => new Set<FilmStockId>(favoriteFilms), [favoriteFilms]);

  const activeFilmIds = useMemo(
    () =>
      new Set(
        layers
          .filter((l) => l.enabled && l.kind === 'film' && l.film)
          .map((l) => l.film!.stock)
      ),
    [layers]
  );

  const activeEffectIds = useMemo(
    () =>
      new Set(
        layers
          .filter((l) => l.enabled && l.kind === 'effect' && l.effectId)
          .map((l) => l.effectId!)
      ),
    [layers]
  );

  const quickFilmStocks = useMemo(() => {
    const picked = FILM_STOCKS.filter((s) => s.id !== 'none' && (favoriteFilmSet.has(s.id) || s.featured));
    return picked.slice(0, 8);
  }, [favoriteFilmSet]);

  const visibleFilmStocks = useMemo(
    () => filterFilmStocks(activeFilmFamily, favoriteFilms, false, filmSearch),
    [activeFilmFamily, favoriteFilms, filmSearch]
  );

  const filteredEffects = useMemo(
    () =>
      activeCategory === 'all' || activeCategory === 'film'
        ? EFFECTS
        : EFFECTS.filter((e) => e.category === activeCategory),
    [activeCategory]
  );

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

  const pendingLayerName = pendingLayer ? getLayerDisplayName(pendingLayer) : null;

  const handleConfirmPending = () => {
    if (!pendingLayer) {
      onToast('Clique em uma película ou efeito para testar antes de adicionar à pilha.');
      return;
    }
    const label = getLayerDisplayName(pendingLayer);
    const res = confirmPendingLayer();
    if (res === 'limit') onToast(`Limite de ${MAX_LAYERS} camadas atingido.`);
    else if (res === 'added') onToast(`${label} adicionado à pilha (${layers.length + 1}/${MAX_LAYERS}).`);
  };

  const handlePickFilm = (id: FilmStockId) => {
    const res = selectFilmFromDock(id);
    if (res === 'limit') onToast(`Limite de ${MAX_LAYERS} camadas atingido.`);
    else if (res === 'added') onToast(`Película empilhada como camada #${layers.length + 1}.`);
  };

  const handlePickEffect = (id: EffectId) => {
    const res = selectEffectFromDock(id);
    if (res === 'limit') onToast(`Limite de ${MAX_LAYERS} camadas atingido.`);
    else if (res === 'added') onToast(`${getEffectById(id)?.shortName ?? id} empilhado.`);
  };

  const atMax = layers.length >= MAX_LAYERS;

  return (
    <>
      <section
        aria-label="Catálogo de películas e efeitos"
        className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--surface-1)]/85 backdrop-blur-md"
      >
        {/* Top Dock Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Unified Studio Mode Pill */}
            <div
              role="group"
              aria-label="Modo de camadas"
              className="flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--surface-2)] p-0.5"
            >
              <button
                type="button"
                aria-pressed={studioMode === 'single'}
                onClick={() => switchToSingleModeSafely()}
                className={`h-7 rounded-full px-3 text-xs font-semibold transition ${
                  studioMode === 'single'
                    ? 'bg-white/[0.15] text-[var(--ink-1)]'
                    : 'text-[var(--ink-3)] hover:text-[var(--ink-1)]'
                }`}
              >
                1× Simples
              </button>
              <button
                type="button"
                aria-pressed={studioMode === 'layers'}
                onClick={() => setStudioMode('layers')}
                className={`flex h-7 items-center gap-1 rounded-full px-3 text-xs font-semibold transition ${
                  studioMode === 'layers'
                    ? 'bg-[var(--film-soft)] text-[var(--film-tone)]'
                    : 'text-[var(--ink-3)] hover:text-[var(--ink-1)]'
                }`}
              >
                <Layers className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span>Pilha {layers.length}</span>
              </button>
            </div>

            {studioMode === 'layers' && (
              <>
                <button
                  type="button"
                  disabled={atMax}
                  onClick={() => {
                    if (!addLayerArmed) {
                      setAddLayerArmed(true);
                    } else {
                      handleConfirmPending();
                    }
                  }}
                  title={
                    pendingLayerName
                      ? `Confirmar e adicionar ${pendingLayerName} à pilha`
                      : 'Clique em um look para testar e depois confirme aqui para adicionar à pilha'
                  }
                  className={`flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition disabled:opacity-35 ${
                    pendingLayer
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)] ring-2 ring-[var(--accent)]/40 shadow-[0_0_16px_var(--accent-soft)]'
                      : 'border border-dashed border-[var(--accent-border)] bg-[var(--accent-soft)]/55 text-[var(--accent)] hover:bg-[var(--accent-soft)]'
                  }`}
                >
                  <Plus className="h-4 w-4" strokeWidth={2.4} aria-hidden="true" />
                  <span>
                    {pendingLayerName
                      ? `Adicionar ${pendingLayerName}`
                      : addLayerArmed
                        ? 'Adicionar à pilha'
                        : 'Modo empilhar'}
                  </span>
                </button>

                {pendingLayer && (
                  <button
                    type="button"
                    onClick={clearPendingLayer}
                    aria-label="Descartar prévia"
                    title="Descartar prévia"
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--pill-bg)] text-[var(--ink-2)] transition hover:text-[var(--ink-1)]"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}

                {!pendingLayer && (
                  <button
                    type="button"
                    aria-pressed={!addLayerArmed}
                    onClick={() => setAddLayerArmed(!addLayerArmed)}
                    className={`h-8 rounded-full border px-2.5 text-[11px] font-semibold transition ${
                      !addLayerArmed
                        ? 'border-[var(--film-tone)] bg-[var(--film-soft)] text-[var(--film-tone)]'
                        : 'border-[var(--border-subtle)] bg-[var(--pill-bg)] text-[var(--ink-3)] hover:text-[var(--ink-1)]'
                    }`}
                    title="Quando ativo, clicar em um efeito substitui a camada selecionada em vez de testar uma nova"
                  >
                    {addLayerArmed ? 'Trocar camada' : 'Trocando selecionada'}
                  </button>
                )}
              </>
            )}

            <span className="mx-1 h-4 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

            {/* Category Pills */}
            {CATEGORIES.map((cat) => {
              const sel = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={sel}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`h-8 rounded-full border px-3 text-xs font-semibold transition ${
                    sel
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--pill-bg)] text-[var(--ink-2)] hover:text-[var(--ink-1)]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* Search & 68-Film Grid Trigger */}
          <div className="flex items-center gap-2">
            {activeCategory === 'film' && (
              <div className="relative flex items-center">
                <Search
                  className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[var(--ink-3)]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={filmSearch}
                  onChange={(e) => setFilmSearch(e.target.value)}
                  placeholder="Filtrar 68 filmes..."
                  aria-label="Filtrar películas 35mm"
                  className="h-8 w-44 rounded-full border border-[var(--border-strong)] bg-[var(--surface-2)] pr-7 pl-8 text-xs text-[var(--ink-1)] placeholder:text-[var(--ink-3)]"
                />
                {filmSearch && (
                  <button
                    type="button"
                    onClick={() => setFilmSearch('')}
                    aria-label="Limpar busca"
                    className="absolute right-2 text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setCatalogOpen(true)}
              className="kino-pill flex h-8 items-center gap-1.5 px-3 text-xs font-semibold text-[var(--ink-1)]"
            >
              <Grid2x2 className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.5} aria-hidden="true" />
              <span>Catálogo 68</span>
            </button>
          </div>
        </div>

        {/* Film Family Sub-strip when in 35MM category */}
        {activeCategory === 'film' && (
          <div className="dock-scroll flex items-center gap-1.5 overflow-x-auto border-b border-[var(--border-subtle)] px-4 py-1.5">
            {FILM_FAMILIES.map((f) => {
              const sel = !filmSearch && activeFilmFamily === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={sel}
                  onClick={() => {
                    setFilmSearch('');
                    setActiveFilmFamily(f.id);
                  }}
                  className={`flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition ${
                    sel
                      ? 'border-[var(--film-tone)] bg-[var(--film-soft)] text-[var(--film-tone)]'
                      : 'border-[var(--border-subtle)] bg-[var(--pill-bg)] text-[var(--ink-2)] hover:text-[var(--ink-1)]'
                  }`}
                >
                  <span>{f.label}</span>
                  <span className="font-mono-num opacity-65">{familyCounts[f.id] ?? 0}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Horizontal Kino Flux Lens Cards */}
        <div
          role="toolbar"
          aria-label="Seleção de películas e efeitos"
          className="dock-scroll flex items-stretch gap-2 overflow-x-auto px-4 py-2.5"
        >
          {layers.length > 0 && (
            <button
              type="button"
              onClick={() => {
                clearLayers();
                onToast('Camadas limpas — exibindo foto original.');
              }}
              className="flex h-12 shrink-0 items-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)] px-3 text-xs font-semibold text-[var(--ink-2)] hover:border-[var(--danger-tone)] hover:text-[var(--danger-tone)]"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>Limpo</span>
            </button>
          )}

          {activeCategory === 'film'
            ? visibleFilmStocks.map((stock) => {
                const active = activeFilmIds.has(stock.id);
                const isPending = pendingLayer?.kind === 'film' && pendingLayer.film?.stock === stock.id;
                const fav = favoriteFilmSet.has(stock.id);
                const thumb = thumbnails[`film:${stock.id}`];
                return (
                  <div
                    key={stock.id}
                    className={`group relative flex h-12 shrink-0 items-center rounded-2xl border pr-1 pl-1.5 transition ${
                      isPending
                        ? 'border-dashed border-[var(--accent)] bg-[var(--accent-soft)]'
                        : active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-subtle)] bg-[var(--pill-bg)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handlePickFilm(stock.id)}
                      className="flex items-center gap-2 pr-2 text-left"
                    >
                      <span className="h-9 w-9 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-0)]">
                        {thumb ? (
                          <img src={thumb} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <span
                            className="block h-full w-full"
                            style={{
                              background: `linear-gradient(135deg, ${stock.swatch[0]}, ${stock.swatch[1]} 65%, ${stock.swatch[2]})`,
                            }}
                          />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="max-w-[104px] truncate text-xs font-semibold text-[var(--ink-1)]">
                          {stock.shortName}
                        </div>
                        <div
                          className={`font-mono-num text-[11px] ${
                            isPending ? 'font-bold text-[var(--accent)]' : 'text-[var(--ink-3)]'
                          }`}
                        >
                          {isPending ? 'PRÉVIA' : stock.era.split('·')[0]}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-pressed={fav}
                      aria-label={fav ? `Remover ${stock.name} dos favoritos` : `Favoritar ${stock.name}`}
                      onClick={() => toggleFavoriteFilm(stock.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-3)] hover:text-[var(--accent)]"
                    >
                      <Star
                        className="h-3.5 w-3.5"
                        strokeWidth={1.5}
                        fill={fav ? 'var(--accent)' : 'none'}
                        color={fav ? 'var(--accent)' : 'currentColor'}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                );
              })
            : (
                <>
                  {activeCategory === 'all' &&
                    quickFilmStocks.map((stock) => {
                      const active = activeFilmIds.has(stock.id);
                      const isPending = pendingLayer?.kind === 'film' && pendingLayer.film?.stock === stock.id;
                      const thumb = thumbnails[`film:${stock.id}`];
                      return (
                        <button
                          key={stock.id}
                          type="button"
                          onClick={() => handlePickFilm(stock.id)}
                          className={`flex h-12 shrink-0 items-center gap-2 rounded-2xl border pr-3 pl-1.5 text-left transition ${
                            isPending
                              ? 'border-dashed border-[var(--accent)] bg-[var(--accent-soft)]'
                              : active
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                : 'border-[var(--border-subtle)] bg-[var(--pill-bg)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <span className="h-9 w-9 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-0)]">
                            {thumb ? (
                              <img src={thumb} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <span
                                className="block h-full w-full"
                                style={{
                                  background: `linear-gradient(135deg, ${stock.swatch[0]}, ${stock.swatch[1]} 65%, ${stock.swatch[2]})`,
                                }}
                              />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="max-w-[96px] truncate text-xs font-semibold text-[var(--ink-1)]">
                              {stock.shortName}
                            </div>
                            <div
                              className={`font-mono-num text-[11px] ${
                                isPending ? 'font-bold text-[var(--accent)]' : 'text-[var(--film-tone)]'
                              }`}
                            >
                              {isPending ? 'PRÉVIA' : '35MM'}
                            </div>
                          </div>
                        </button>
                      );
                    })}

                  {filteredEffects.map((fx) => {
                    const active = activeEffectIds.has(fx.id);
                    const isPending = pendingLayer?.kind === 'effect' && pendingLayer.effectId === fx.id;
                    const thumb = thumbnails[`effect:${fx.id}`];
                    return (
                      <button
                        key={fx.id}
                        type="button"
                        onClick={() => handlePickEffect(fx.id)}
                        className={`flex h-12 shrink-0 items-center gap-2 rounded-2xl border pr-3 pl-1.5 text-left transition ${
                          isPending
                            ? 'border-dashed border-[var(--accent)] bg-[var(--accent-soft)]'
                            : active
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                              : 'border-[var(--border-subtle)] bg-[var(--pill-bg)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <span className="h-9 w-9 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-2)]">
                          {thumb ? (
                            <img src={thumb} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <span className="flex h-full w-full items-center justify-center text-xs text-[var(--ink-3)]">
                              FX
                            </span>
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="max-w-[100px] truncate text-xs font-semibold text-[var(--ink-1)]">
                            {fx.shortName}
                          </div>
                          <div
                            className={`font-mono-num text-[11px] ${
                              isPending ? 'font-bold text-[var(--accent)]' : 'text-[var(--ink-3)]'
                            }`}
                          >
                            {isPending ? 'PRÉVIA' : fx.badge === 'CPU' ? 'CPU' : 'FX'}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </>
              )}
        </div>
      </section>

      <FilmCatalogModal
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        activeStockId={pendingLayer?.kind === 'film' && pendingLayer.film ? pendingLayer.film.stock : null}
        thumbnails={thumbnails}
        onSelectStock={handlePickFilm}
      />
    </>
  );
});

export default EffectDock;
