import { Film, Layers, Plus, SlidersHorizontal, Sparkles, Trash2, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { FILM_STOCKS } from '../effects/filmStocks';
import { EFFECTS, getLayerDisplayName } from '../effects/registry';
import type { ThumbnailMap } from '../engine/ThumbnailGenerator';
import { getSelectedLayer, MAX_LAYERS, useEditorStore } from '../store/useEditorStore';
import type { EffectCategory } from '../types/editor';

interface EffectDockProps {
  thumbnails: ThumbnailMap;
  onToast: (msg: string) => void;
}

const CATEGORIES: { id: EffectCategory; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'film', label: 'Filme Retrô' },
  { id: 'glitch', label: 'Glitch' },
  { id: 'retro', label: 'Retrô' },
  { id: 'geometry', label: 'Geometria' },
  { id: 'tactile', label: 'Tátil' },
];

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0d0d12] rounded-xl';

export function EffectDock({ thumbnails, onToast }: EffectDockProps) {
  const {
    activeCategory,
    setActiveCategory,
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
    setMobileSheetOpen,
  } = useEditorStore(
    useShallow((s) => ({
      activeCategory: s.activeCategory,
      setActiveCategory: s.setActiveCategory,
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
      setMobileSheetOpen: s.setMobileSheetOpen,
    }))
  );

  const selectedLayer = getSelectedLayer(layers, selectedLayerId);
  const selectedLayerIndex = selectedLayer
    ? layers.findIndex((l) => l.id === selectedLayer.id) + 1
    : 0;

  const showFilmItems = activeCategory === 'film';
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
    const ok = selectEffectFromDock(id);
    if (!ok) {
      onToast(`Limite de ${MAX_LAYERS} camadas atingido.`);
    }
  };

  const handlePickFilm = (stockId: (typeof FILM_STOCKS)[number]['id']) => {
    const ok = selectFilmFromDock(stockId);
    if (!ok) {
      onToast(`Limite de ${MAX_LAYERS} camadas atingido.`);
    }
  };

  return (
    <section
      aria-label="Galeria de efeitos e películas"
      className="pb-safe z-20 border-t border-white/10 bg-[#0d0d12]/95 backdrop-blur-xl"
    >
      {/* Top row: Mode Switch (Simples | Camadas) + Layer Target Banner + Categories + Mobile Ajustar */}
      <div className="flex items-center justify-between gap-2 px-3 pt-2 pb-1.5">
        <div className="dock-scroll flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pr-2">
          <div
            role="group"
            aria-label="Modo de edição"
            className="flex shrink-0 items-center rounded-full border border-white/10 bg-white/[0.04] p-0.5"
          >
            <button
              type="button"
              aria-pressed={studioMode === 'single'}
              onClick={() => handleModeSwitch('single')}
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                studioMode === 'single'
                  ? 'bg-zinc-200 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Simples
            </button>
            <button
              type="button"
              aria-pressed={studioMode === 'layers'}
              onClick={() => handleModeSwitch('layers')}
              className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                studioMode === 'layers'
                  ? 'bg-sky-400 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Layers className="h-2.5 w-2.5" />
              <span>Camadas</span>
              {layers.length > 0 && (
                <span className="font-mono-num rounded-full bg-black/25 px-1 text-[9px]">
                  {layers.length}
                </span>
              )}
            </button>
          </div>

          {studioMode === 'layers' && (
            <>
              <button
                type="button"
                aria-pressed={addLayerArmed}
                onClick={() => setAddLayerArmed(!addLayerArmed)}
                className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold transition ${
                  addLayerArmed
                    ? 'border-amber-400 bg-amber-500 text-zinc-950'
                    : 'border-sky-400/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                }`}
              >
                <Plus className="h-3 w-3" />
                <span>
                  {addLayerArmed ? `Nova Camada #${layers.length + 1}` : 'Empilhar'}
                </span>
              </button>

              {!addLayerArmed && selectedLayer && (
                <span className="hidden shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-zinc-300 md:inline">
                  Editando #{selectedLayerIndex}:{' '}
                  <strong className="text-amber-300">{getLayerDisplayName(selectedLayer)}</strong>
                </span>
              )}
            </>
          )}

          <div className="h-3.5 w-px shrink-0 bg-white/10" />

          {CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveCategory(cat.id)}
                className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'bg-amber-500 text-zinc-950 shadow-sm'
                    : 'bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-zinc-200'
                }`}
              >
                {cat.id === 'film' && <Film className="h-3 w-3" />}
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setMobileSheetOpen(true)}
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 text-[11px] font-semibold text-amber-200 lg:hidden"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Ajustar</span>
        </button>
      </div>

      {/* Live Thumbnail Strip */}
      <div
        role="toolbar"
        aria-label={showFilmItems ? 'Perfis de filme analógico' : 'Efeitos digitais'}
        className="dock-scroll flex items-end gap-2 overflow-x-auto px-3 pt-1 pb-2.5"
      >
        {showFilmItems ? (
          FILM_STOCKS.map((stock) => {
            const selected = stock.id === 'none' ? isRaw : activeFilmIds.has(stock.id);
            const thumb = thumbnails[`film:${stock.id}`];
            return (
              <button
                key={stock.id}
                type="button"
                aria-pressed={selected}
                onClick={() => handlePickFilm(stock.id)}
                className={`group flex shrink-0 flex-col items-center gap-1 ${FOCUS_RING}`}
              >
                <div
                  className={`relative h-14 w-14 overflow-hidden rounded-xl border transition-all duration-150 sm:h-15 sm:w-15 sm:group-hover:-translate-y-0.5 sm:group-hover:scale-105 ${
                    selected
                      ? 'border-sky-400 ring-2 ring-sky-400/40'
                      : 'border-white/10 bg-[#18181f] group-hover:border-white/25'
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
                  <div className="absolute inset-x-0 bottom-0 flex h-1">
                    <span className="flex-1" style={{ background: stock.swatch[0] }} />
                    <span className="flex-1" style={{ background: stock.swatch[1] }} />
                    <span className="flex-1" style={{ background: stock.swatch[2] }} />
                  </div>
                </div>
                <span
                  className={`max-w-[64px] truncate text-[10px] font-medium ${
                    selected ? 'text-sky-300' : 'text-zinc-400 group-hover:text-zinc-200'
                  }`}
                >
                  {stock.shortName}
                </span>
              </button>
            );
          })
        ) : (
          <>
            {/* Mode-aware first tile:
                - Simples: Limpo (RAW) clears everything
                - Camadas + Armed: Cancelar cancels adding new layer
                - Camadas + Editing: Remover removes ONLY the selected layer (protects Layer 1!) */}
            <button
              type="button"
              aria-pressed={studioMode === 'single' ? isRaw : false}
              onClick={() => {
                if (studioMode === 'single') {
                  clearLayers();
                } else if (addLayerArmed) {
                  setAddLayerArmed(false);
                } else if (selectedLayer) {
                  removeLayer(selectedLayer.id);
                }
              }}
              className={`group flex shrink-0 flex-col items-center gap-1 ${FOCUS_RING}`}
            >
              <div
                className={`relative flex h-14 w-14 items-center justify-center overflow-hidden rounded-xl border transition-all duration-150 sm:h-15 sm:w-15 sm:group-hover:-translate-y-0.5 sm:group-hover:scale-105 ${
                  studioMode === 'single' && isRaw
                    ? 'border-amber-400 ring-2 ring-amber-400/40'
                    : 'border-white/10 bg-[#18181f] group-hover:border-white/25'
                }`}
              >
                {studioMode === 'layers' && addLayerArmed ? (
                  <X className="h-5 w-5 text-amber-300" />
                ) : studioMode === 'layers' && selectedLayer ? (
                  <Trash2 className="h-5 w-5 text-red-400" />
                ) : thumbnails['effect:none'] ? (
                  <img
                    src={thumbnails['effect:none']}
                    alt="Limpo"
                    className="h-full w-full object-cover opacity-85"
                    draggable={false}
                  />
                ) : (
                  <Sparkles className="h-5 w-5 text-zinc-500" />
                )}
                {studioMode === 'single' && (
                  <span className="absolute top-1 right-1 rounded bg-black/75 px-1 text-[8px] font-semibold text-zinc-300">
                    RAW
                  </span>
                )}
              </div>
              <span
                className={`max-w-[64px] truncate text-[10px] font-medium ${
                  studioMode === 'single' && isRaw ? 'text-amber-300' : 'text-zinc-400'
                }`}
              >
                {studioMode === 'layers'
                  ? addLayerArmed
                    ? 'Cancelar'
                    : selectedLayer
                      ? `Rem. #${selectedLayerIndex}`
                      : 'Limpo'
                  : 'Limpo'}
              </span>
            </button>

            {/* Quick Film Stocks inline in "Todos" */}
            {activeCategory === 'all' &&
              FILM_STOCKS.filter((s) =>
                ['cinestill-800t', 'gold-200', 'portra-400', 'aerochrome-ir', 'digicam-ccd'].includes(
                  s.id
                )
              ).map((stock) => {
                const selected = activeFilmIds.has(stock.id);
                const thumb = thumbnails[`film:${stock.id}`];
                return (
                  <button
                    key={`quick-film-${stock.id}`}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handlePickFilm(stock.id)}
                    className={`group flex shrink-0 flex-col items-center gap-1 ${FOCUS_RING}`}
                  >
                    <div
                      className={`relative h-14 w-14 overflow-hidden rounded-xl border transition-all duration-150 sm:h-15 sm:w-15 sm:group-hover:-translate-y-0.5 sm:group-hover:scale-105 ${
                        selected
                          ? 'border-sky-400 ring-2 ring-sky-400/40'
                          : 'border-white/10 bg-[#18181f] group-hover:border-white/25'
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
                      <span className="absolute top-1 left-1 rounded bg-sky-500/90 px-1 text-[8px] font-bold text-zinc-950">
                        35MM
                      </span>
                    </div>
                    <span
                      className={`max-w-[64px] truncate text-[10px] font-medium ${
                        selected ? 'text-sky-300' : 'text-zinc-400'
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
                  className={`group flex shrink-0 flex-col items-center gap-1 ${FOCUS_RING}`}
                >
                  <div
                    className={`relative h-14 w-14 overflow-hidden rounded-xl border transition-all duration-150 sm:h-15 sm:w-15 sm:group-hover:-translate-y-0.5 sm:group-hover:scale-105 ${
                      selected
                        ? 'border-amber-400 ring-2 ring-amber-400/40'
                        : 'border-white/10 bg-[#18181f] group-hover:border-white/25'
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
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-950 text-[10px] font-semibold text-zinc-500">
                        {fx.shortName.slice(0, 3)}
                      </div>
                    )}
                    {fx.badge && (
                      <span className="absolute top-1 right-1 rounded bg-black/75 px-1 text-[7.5px] font-semibold tracking-wide text-amber-300">
                        {fx.badge}
                      </span>
                    )}
                  </div>
                  <span
                    className={`max-w-[64px] truncate text-[10px] font-medium ${
                      selected ? 'text-amber-300' : 'text-zinc-400 group-hover:text-zinc-200'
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
