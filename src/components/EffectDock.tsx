import { Film, Layers, Plus, Search, Sparkles, Star, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { FILM_FAMILIES, FILM_STOCKS, filterFilmStocks } from '../effects/filmStocks';
import { EFFECTS, getLayerDisplayName } from '../effects/registry';
import type { ThumbnailMap } from '../engine/ThumbnailGenerator';
import { getSelectedLayer, MAX_LAYERS, useEditorStore } from '../store/useEditorStore';
import type { EffectCategory } from '../types/editor';

interface EffectDockProps {
  thumbnails: ThumbnailMap;
  onToast: (msg: string) => void;
}

const CATEGORIES: { id: EffectCategory; label: string }[] = [
  { id: 'all', label: 'TODOS' },
  { id: 'film', label: 'FILME 35MM' },
  { id: 'glitch', label: 'GLITCH' },
  { id: 'retro', label: 'RETRÔ' },
  { id: 'geometry', label: 'GEOMETRIA' },
  { id: 'tactile', label: 'TÁTIL' },
];

/**
 * Desktop-only flat 1px-hairline Film & Effects Dock.
 * On viewports < 1024px, MobileGridDeck handles the complete zero-occlusion thumb workflow.
 */
export function EffectDock({ thumbnails, onToast }: EffectDockProps) {
  const {
    activeCategory,
    setActiveCategory,
    activeFilmFamily,
    setActiveFilmFamily,
    favoriteFilms,
    toggleFavoriteFilm,
    studioMode,
    setStudioMode,
    addLayerArmed,
    setAddLayerArmed,
    layers,
    selectedLayerId,
    selectEffectFromDock,
    selectFilmFromDock,
    clearLayers,
    removeLayer,
  } = useEditorStore(
    useShallow((s) => ({
      activeCategory: s.activeCategory,
      setActiveCategory: s.setActiveCategory,
      activeFilmFamily: s.activeFilmFamily,
      setActiveFilmFamily: s.setActiveFilmFamily,
      favoriteFilms: s.favoriteFilms,
      toggleFavoriteFilm: s.toggleFavoriteFilm,
      studioMode: s.studioMode,
      setStudioMode: s.setStudioMode,
      addLayerArmed: s.addLayerArmed,
      setAddLayerArmed: s.setAddLayerArmed,
      layers: s.recipe.layers,
      selectedLayerId: s.selectedLayerId,
      selectEffectFromDock: s.selectEffectFromDock,
      selectFilmFromDock: s.selectFilmFromDock,
      clearLayers: s.clearLayers,
      removeLayer: s.removeLayer,
    }))
  );

  const [filmQuery, setFilmQuery] = useState('');
  const selectedLayer = getSelectedLayer(layers, selectedLayerId);
  const selectedLayerIndex = selectedLayer
    ? layers.findIndex((l) => l.id === selectedLayer.id) + 1
    : 0;
  const atMaxLayers = layers.length >= MAX_LAYERS;

  const showFilmItems = activeCategory === 'film';
  const favoriteFilmSet = new Set(favoriteFilms);
  const visibleFilmStocks = showFilmItems
    ? filterFilmStocks(activeFilmFamily, favoriteFilms, true, filmQuery)
    : [];
  const quickFilmStocks = (() => {
    const byId = new Map(FILM_STOCKS.map((s) => [s.id, s]));
    const favList = favoriteFilms
      .map((id) => byId.get(id))
      .filter((s): s is (typeof FILM_STOCKS)[number] => Boolean(s && s.id !== 'none'));
    const featuredList = FILM_STOCKS.filter(
      (s) => s.id !== 'none' && s.featured && !favoriteFilmSet.has(s.id)
    );
    return [...favList, ...featuredList].slice(0, 8);
  })();
  const filteredEffects =
    activeCategory === 'all'
      ? EFFECTS
      : activeCategory === 'film'
        ? []
        : EFFECTS.filter((e) => e.category === activeCategory);

  const activeEffectIds = new Set(
    layers.filter((l) => l.enabled && l.kind === 'effect' && l.effectId).map((l) => l.effectId!)
  );
  const activeFilmIds = new Set(
    layers.filter((l) => l.enabled && l.kind === 'film' && l.film).map((l) => l.film!.stock)
  );
  const isRaw = layers.length === 0;

  const handleModeSwitch = (target: 'single' | 'layers') => {
    if (target === 'single' && layers.length > 1) {
      const kept = selectedLayer ? getLayerDisplayName(selectedLayer) : 'camada ativa';
      setStudioMode('single');
      onToast(`Modo Simples: mantida apenas "${kept}" (Ctrl+Z restaura todas).`);
      return;
    }
    setStudioMode(target);
  };

  const handlePickEffect = (id: (typeof EFFECTS)[number]['id']) => {
    const res = selectEffectFromDock(id);
    if (res === 'limit') {
      onToast(`Limite de ${MAX_LAYERS} camadas atingido.`);
    } else if (res === 'added') {
      const fx = EFFECTS.find((e) => e.id === id);
      onToast(`Camada #${layers.length + 1} adicionada: ${fx?.shortName ?? id}`);
    }
  };

  const handlePickFilm = (stockId: (typeof FILM_STOCKS)[number]['id']) => {
    const res = selectFilmFromDock(stockId);
    if (res === 'limit') {
      onToast(`Limite de ${MAX_LAYERS} camadas atingido.`);
    } else if (res === 'added') {
      const st = FILM_STOCKS.find((s) => s.id === stockId);
      onToast(`Camada #${layers.length + 1} adicionada: ${st?.shortName ?? stockId}`);
    }
  };

  return (
    <section
      aria-label="Galeria de efeitos e películas"
      className="z-20 hidden shrink-0 border-t border-[var(--border-strong)] bg-[var(--surface-1)] lg:block"
    >
      {/* Hairline Control Header */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-3 py-1.5">
        <div className="dock-scroll flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
          <div
            role="group"
            aria-label="Modo de edição"
            className="flex shrink-0 border border-[var(--border-strong)] bg-[var(--surface-0)]"
          >
            <button
              type="button"
              aria-pressed={studioMode === 'single'}
              onClick={() => handleModeSwitch('single')}
              className={`font-mono-num px-2.5 py-1 text-[10px] font-semibold tracking-wider uppercase transition ${
                studioMode === 'single'
                  ? 'bg-[var(--ink-1)] text-[var(--surface-0)]'
                  : 'text-[var(--ink-2)] hover:text-[var(--ink-1)]'
              }`}
            >
              SIMPLES
            </button>
            <button
              type="button"
              aria-pressed={studioMode === 'layers'}
              onClick={() => handleModeSwitch('layers')}
              className={`font-mono-num flex items-center gap-1.5 border-l border-[var(--border-strong)] px-2.5 py-1 text-[10px] font-semibold tracking-wider uppercase transition ${
                studioMode === 'layers'
                  ? 'bg-[var(--film-tone)] text-black'
                  : 'text-[var(--ink-2)] hover:text-[var(--ink-1)]'
              }`}
            >
              <Layers className="h-3 w-3" aria-hidden="true" />
              <span>CAMADAS</span>
              {layers.length > 0 && (
                <span className="font-mono-num bg-black/25 px-1 text-[9px]">{layers.length}</span>
              )}
            </button>
          </div>

          {studioMode === 'layers' && (
            <div
              role="group"
              aria-label="Ação do clique no dock"
              className="flex shrink-0 border border-[var(--border-strong)] bg-[var(--surface-0)]"
            >
              <button
                type="button"
                disabled={atMaxLayers}
                aria-pressed={addLayerArmed && !atMaxLayers}
                onClick={() => setAddLayerArmed(true)}
                title={
                  atMaxLayers
                    ? `Limite de ${MAX_LAYERS} camadas atingido`
                    : 'Cada clique no dock adiciona uma nova camada na pilha'
                }
                className={`font-mono-num flex items-center gap-1 px-2 py-1 text-[10px] font-semibold tracking-wider uppercase transition disabled:opacity-45 ${
                  addLayerArmed && !atMaxLayers
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'text-[var(--ink-2)] hover:text-[var(--ink-1)]'
                }`}
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                <span>
                  {atMaxLayers ? `MÁX ${MAX_LAYERS}/${MAX_LAYERS}` : `EMPILHAR #${layers.length + 1}`}
                </span>
              </button>
              {selectedLayer && (
                <button
                  type="button"
                  aria-pressed={!addLayerArmed}
                  onClick={() => setAddLayerArmed(false)}
                  title="Substituir apenas a camada selecionada ao clicar no dock"
                  className={`font-mono-num border-l border-[var(--border-strong)] px-2 py-1 text-[10px] font-semibold tracking-wider uppercase transition ${
                    !addLayerArmed
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--ink-2)] hover:text-[var(--ink-1)]'
                  }`}
                >
                  TROCAR #{selectedLayerIndex}: {getLayerDisplayName(selectedLayer)}
                </button>
              )}
            </div>
          )}

          <div className="h-4 w-px shrink-0 bg-[var(--border-strong)]" />

          {CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveCategory(cat.id)}
                className={`font-mono-num flex shrink-0 items-center gap-1 rounded-[2px] border px-2.5 py-1 text-[10px] font-semibold tracking-wider uppercase transition ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border-transparent text-[var(--ink-2)] hover:border-[var(--border-strong)] hover:text-[var(--ink-1)]'
                }`}
              >
                {cat.id === 'film' && <Film className="h-3 w-3" aria-hidden="true" />}
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Film Family Sub-Filter Bar + Quick Search */}
      {showFilmItems && (
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-0)] px-3 py-1">
          <div
            role="group"
            aria-label="Famílias de película"
            className="dock-scroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto"
          >
            {FILM_FAMILIES.map((fam) => {
              const isActive = !filmQuery.trim() && activeFilmFamily === fam.id;
              const count =
                fam.id === 'all'
                  ? FILM_STOCKS.length - 1
                  : fam.id === 'favorites'
                    ? favoriteFilms.length
                    : FILM_STOCKS.filter((s) => s.id !== 'none' && s.family === fam.id).length;
              return (
                <button
                  key={fam.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    setFilmQuery('');
                    setActiveFilmFamily(fam.id);
                  }}
                  className={`font-mono-num flex shrink-0 items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[9.5px] font-semibold tracking-wider uppercase transition ${
                    isActive
                      ? 'border-[var(--film-tone)] bg-[#38bdf8]/15 text-[var(--film-tone)]'
                      : 'border-transparent text-[var(--ink-2)] hover:border-[var(--border-subtle)] hover:text-[var(--ink-1)]'
                  }`}
                >
                  <span>{fam.label}</span>
                  <span className="text-[var(--ink-3)]">{count}</span>
                </button>
              );
            })}
          </div>
          <div className="relative flex w-40 shrink-0 items-center">
            <Search
              className="pointer-events-none absolute left-2 h-3 w-3 text-[var(--ink-3)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filmQuery}
              onChange={(e) => setFilmQuery(e.target.value)}
              placeholder="Buscar filme..."
              aria-label="Buscar película por nome ou era"
              className="font-mono-num h-6 w-full rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-1)] pr-6 pl-6 text-[10px] text-[var(--ink-1)] placeholder:text-[var(--ink-3)] focus:border-[var(--accent)] focus:outline-none"
            />
            {filmQuery && (
              <button
                type="button"
                onClick={() => setFilmQuery('')}
                aria-label="Limpar busca de película"
                className="absolute right-1 flex h-4 w-4 items-center justify-center text-[var(--ink-3)] hover:text-[var(--ink-1)]"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Live Flat Thumbnail Strip */}
      <div
        role="toolbar"
        aria-label={showFilmItems ? 'Perfis de filme analógico' : 'Efeitos digitais'}
        className="dock-scroll flex items-end gap-2 overflow-x-auto bg-[var(--surface-0)] px-3 py-2.5"
      >
        {showFilmItems ? (
          <>
            {visibleFilmStocks.map((stock) => {
              const selected = stock.id === 'none' ? isRaw : activeFilmIds.has(stock.id);
              const isFav = favoriteFilmSet.has(stock.id);
              const thumb = thumbnails[`film:${stock.id}`];
              return (
                <div
                  key={stock.id}
                  className="group relative flex shrink-0 flex-col items-stretch text-left"
                >
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handlePickFilm(stock.id)}
                    title={`${stock.name} — ${stock.era}`}
                    className="flex flex-col items-stretch text-left"
                  >
                    <div
                      className={`relative h-[60px] w-[60px] overflow-hidden border transition ${
                        selected
                          ? 'border-[var(--accent)]'
                          : 'border-[var(--border-strong)] bg-[var(--surface-1)] group-hover:border-[var(--ink-2)]'
                      }`}
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={stock.name}
                          className="h-full w-full object-cover"
                          draggable={false}
                        />
                      ) : (
                        <div
                          className="h-full w-full"
                          style={{
                            background: `linear-gradient(135deg, ${stock.swatch[0]}, ${stock.swatch[1]}, ${stock.swatch[2]})`,
                          }}
                        />
                      )}
                      <div className="absolute inset-x-0 bottom-0 flex h-[3px]">
                        <span className="flex-1" style={{ background: stock.swatch[0] }} />
                        <span className="flex-1" style={{ background: stock.swatch[1] }} />
                        <span className="flex-1" style={{ background: stock.swatch[2] }} />
                      </div>
                    </div>
                    <span
                      className={`font-mono-num mt-1 max-w-[60px] truncate text-[9.5px] font-semibold tracking-wide uppercase ${
                        selected
                          ? 'text-[var(--accent)]'
                          : 'text-[var(--ink-2)] group-hover:text-[var(--ink-1)]'
                      }`}
                    >
                      {stock.shortName}
                    </span>
                  </button>
                  {stock.id !== 'none' && (
                    <button
                      type="button"
                      aria-pressed={isFav}
                      aria-label={
                        isFav
                          ? `Remover ${stock.name} dos favoritos`
                          : `Favoritar ${stock.name}`
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavoriteFilm(stock.id);
                      }}
                      className={`absolute top-0.5 right-0.5 flex h-5 w-5 items-center justify-center bg-black/80 transition ${
                        isFav
                          ? 'text-[var(--accent)] opacity-100'
                          : 'text-[var(--ink-2)] opacity-0 group-hover:opacity-100 hover:text-[var(--accent)] focus:opacity-100'
                      }`}
                    >
                      <Star
                        className="h-3 w-3"
                        fill={isFav ? 'currentColor' : 'none'}
                        aria-hidden="true"
                      />
                    </button>
                  )}
                </div>
              );
            })}
            {filmQuery.trim() && visibleFilmStocks.length <= 1 && (
              <div className="font-mono-num flex h-[60px] items-center px-3 text-[10.5px] text-[var(--ink-2)]">
                Nenhuma película encontrada para "{filmQuery.trim()}".
              </div>
            )}
            {!filmQuery.trim() && activeFilmFamily === 'favorites' && favoriteFilms.length === 0 && (
              <div className="font-mono-num flex h-[60px] items-center px-3 text-[10.5px] text-[var(--ink-2)]">
                Clique na ★ em qualquer película para fixar seus favoritos aqui.
              </div>
            )}
          </>
        ) : (
          <>
            <button
              type="button"
              aria-pressed={studioMode === 'single' ? isRaw : false}
              onClick={() => {
                if (studioMode === 'single') clearLayers();
                else if (selectedLayer) removeLayer(selectedLayer.id);
              }}
              className="group flex shrink-0 flex-col items-stretch text-left"
            >
              <div
                className={`relative flex h-[60px] w-[60px] items-center justify-center overflow-hidden border transition ${
                  studioMode === 'single' && isRaw
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-strong)] bg-[var(--surface-1)] group-hover:border-[var(--ink-2)]'
                }`}
              >
                {studioMode === 'layers' && selectedLayer ? (
                  <Trash2 className="h-5 w-5 text-[var(--danger-tone)]" aria-hidden="true" />
                ) : thumbnails['effect:none'] ? (
                  <img
                    src={thumbnails['effect:none']}
                    alt="Limpo"
                    className="h-full w-full object-cover opacity-85"
                    draggable={false}
                  />
                ) : (
                  <Sparkles className="h-5 w-5 text-[var(--ink-3)]" aria-hidden="true" />
                )}
                {studioMode === 'single' && (
                  <span className="font-mono-num absolute top-0.5 right-0.5 bg-black/85 px-1 text-[8px] font-semibold text-[var(--ink-1)]">
                    RAW
                  </span>
                )}
              </div>
              <span
                className={`font-mono-num mt-1 max-w-[60px] truncate text-[9.5px] font-semibold uppercase ${
                  studioMode === 'single' && isRaw ? 'text-[var(--accent)]' : 'text-[var(--ink-2)]'
                }`}
              >
                {studioMode === 'layers'
                  ? selectedLayer
                    ? `REM #${selectedLayerIndex}`
                    : 'LIMPO'
                  : 'LIMPO'}
              </span>
            </button>

            {activeCategory === 'all' &&
              quickFilmStocks.map((stock) => {
                const selected = activeFilmIds.has(stock.id);
                const thumb = thumbnails[`film:${stock.id}`];
                return (
                  <button
                    key={`quick-film-${stock.id}`}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handlePickFilm(stock.id)}
                    className="group flex shrink-0 flex-col items-stretch text-left"
                  >
                    <div
                      className={`relative h-[60px] w-[60px] overflow-hidden border transition ${
                        selected
                          ? 'border-[var(--accent)]'
                          : 'border-[var(--border-strong)] bg-[var(--surface-1)] group-hover:border-[var(--ink-2)]'
                      }`}
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={stock.name}
                          className="h-full w-full object-cover"
                          draggable={false}
                        />
                      ) : (
                        <div
                          className="h-full w-full"
                          style={{
                            background: `linear-gradient(135deg, ${stock.swatch[0]}, ${stock.swatch[1]})`,
                          }}
                        />
                      )}
                      <span className="font-mono-num absolute top-0.5 left-0.5 bg-[var(--film-tone)] px-1 text-[7.5px] font-bold text-black">
                        35MM
                      </span>
                    </div>
                    <span
                      className={`font-mono-num mt-1 max-w-[60px] truncate text-[9.5px] font-semibold uppercase ${
                        selected
                          ? 'text-[var(--accent)]'
                          : 'text-[var(--ink-2)] group-hover:text-[var(--ink-1)]'
                      }`}
                    >
                      {stock.shortName}
                    </span>
                  </button>
                );
              })}

            {filteredEffects.map((fx) => {
              const selected = activeEffectIds.has(fx.id);
              const thumb = thumbnails[`effect:${fx.id}`];
              return (
                <button
                  key={fx.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handlePickEffect(fx.id)}
                  className="group flex shrink-0 flex-col items-stretch text-left"
                >
                  <div
                    className={`relative h-[60px] w-[60px] overflow-hidden border transition ${
                      selected
                        ? 'border-[var(--accent)]'
                        : 'border-[var(--border-strong)] bg-[var(--surface-1)] group-hover:border-[var(--ink-2)]'
                    }`}
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={fx.name}
                        className="h-full w-full object-cover"
                        draggable={false}
                      />
                    ) : (
                      <div className="font-mono-num flex h-full w-full items-center justify-center bg-[var(--surface-2)] text-[10px] font-semibold text-[var(--ink-3)]">
                        {fx.shortName.slice(0, 3)}
                      </div>
                    )}
                    {fx.badge && (
                      <span className="font-mono-num absolute top-0.5 right-0.5 bg-black/85 px-1 text-[7.5px] font-semibold text-[var(--accent)]">
                        {fx.badge}
                      </span>
                    )}
                  </div>
                  <span
                    className={`font-mono-num mt-1 max-w-[60px] truncate text-[9.5px] font-semibold uppercase ${
                      selected
                        ? 'text-[var(--accent)]'
                        : 'text-[var(--ink-2)] group-hover:text-[var(--ink-1)]'
                    }`}
                  >
                    {fx.shortName}
                  </span>
                </button>
              );
            })}
          </>
        )}
      </div>
    </section>
  );
}
