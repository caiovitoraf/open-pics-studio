import {
  ArrowDown,
  ArrowUp,
  Copy,
  Crop,
  Eye,
  EyeOff,
  Film,
  FlipHorizontal2,
  FlipVertical2,
  Focus,
  Layers,
  Plus,
  RotateCcw,
  RotateCw,
  Search,
  Sliders,
  Sparkles,
  Star,
  SunMedium,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { FILM_FAMILIES, filterFilmStocks, getFilmStockById } from '../effects/filmStocks';
import {
  BLEND_OPTIONS,
  DEFAULT_MASK,
  DEFAULT_POST,
  DEFAULT_PRE,
  getEffectById,
  getLayerDisplayName,
} from '../effects/registry';
import type { StoredLutRecord } from '../engine/lutStorage';
import {
  getSelectedLayer,
  hasActivePost,
  hasNonDefaultCrop,
  hasNonDefaultPre,
  MAX_LAYERS,
  useEditorStore,
  type PanelTab,
} from '../store/useEditorStore';
import type { AspectRatioPreset, BlendMode } from '../types/editor';
import { ColorRow, SelectRow, SliderRow, TickDial, ToggleRow } from './SliderControl';

interface ControlPanelProps {
  luts: StoredLutRecord[];
  onImportLutFile: (file: File) => void;
  onDeleteLut: (id: string) => void;
  onToast: (msg: string) => void;
}

const TABS: { id: PanelTab; label: string; icon: typeof Sparkles }[] = [
  { id: 'layers', label: 'STK', icon: Layers },
  { id: 'adjust', label: 'AJST', icon: Sliders },
  { id: 'color', label: 'COR', icon: SunMedium },
  { id: 'post', label: 'ACAB', icon: Wand2 },
  { id: 'mask', label: 'MÁSC', icon: Focus },
  { id: 'crop', label: 'CROP', icon: Crop },
];

const ASPECT_OPTIONS: { id: AspectRatioPreset; label: string }[] = [
  { id: 'original', label: 'ORIG' },
  { id: '1:1', label: '1:1' },
  { id: '4:5', label: '4:5' },
  { id: '9:16', label: '9:16' },
  { id: '3:2', label: '3:2' },
  { id: '16:9', label: '16:9' },
  { id: '2.39:1', label: '2.39' },
];

/**
 * Desktop-only 1px-hairline Inspector Console (MBL Grid Deck).
 * On viewports < 1024px, MobileGridDeck provides full zero-occlusion access to every control.
 */
export function ControlPanel({ luts, onImportLutFile, onDeleteLut, onToast }: ControlPanelProps) {
  const {
    recipe,
    studioMode,
    addLayerArmed,
    selectedLayerId,
    soloLayerId,
    activeTab,
    activeFilmFamily,
    favoriteFilms,
    setActiveTab,
    setActiveFilmFamily,
    toggleFavoriteFilm,
    setStudioMode,
    setAddLayerArmed,
    setActiveCategory,
    commitSnapshot,
    selectLayer,
    changeFilmLayerStock,
    toggleLayerEnabled,
    toggleSoloLayer,
    moveLayer,
    duplicateLayer,
    removeLayer,
    addLutLayer,
    updateLayer,
    updateLayerParam,
    updateLayerFilm,
    updateLayerMask,
    resetLayerParams,
    resetLayerMask,
    updatePre,
    updatePost,
    updateCrop,
    resetPre,
    resetPost,
    resetCrop,
  } = useEditorStore(
    useShallow((s) => ({
      recipe: s.recipe,
      studioMode: s.studioMode,
      addLayerArmed: s.addLayerArmed,
      selectedLayerId: s.selectedLayerId,
      soloLayerId: s.soloLayerId,
      activeTab: s.activeTab,
      activeFilmFamily: s.activeFilmFamily,
      favoriteFilms: s.favoriteFilms,
      setActiveTab: s.setActiveTab,
      setActiveFilmFamily: s.setActiveFilmFamily,
      toggleFavoriteFilm: s.toggleFavoriteFilm,
      setStudioMode: s.setStudioMode,
      setAddLayerArmed: s.setAddLayerArmed,
      setActiveCategory: s.setActiveCategory,
      commitSnapshot: s.commitSnapshot,
      selectLayer: s.selectLayer,
      changeFilmLayerStock: s.changeFilmLayerStock,
      toggleLayerEnabled: s.toggleLayerEnabled,
      toggleSoloLayer: s.toggleSoloLayer,
      moveLayer: s.moveLayer,
      duplicateLayer: s.duplicateLayer,
      removeLayer: s.removeLayer,
      addLutLayer: s.addLutLayer,
      updateLayer: s.updateLayer,
      updateLayerParam: s.updateLayerParam,
      updateLayerFilm: s.updateLayerFilm,
      updateLayerMask: s.updateLayerMask,
      resetLayerParams: s.resetLayerParams,
      resetLayerMask: s.resetLayerMask,
      updatePre: s.updatePre,
      updatePost: s.updatePost,
      updateCrop: s.updateCrop,
      resetPre: s.resetPre,
      resetPost: s.resetPost,
      resetCrop: s.resetCrop,
    }))
  );

  const selectedLayer = getSelectedLayer(recipe.layers, selectedLayerId);
  const lutInputRef = useRef<HTMLInputElement>(null);
  const [filmQuery, setFilmQuery] = useState('');
  const atMaxLayers = recipe.layers.length >= MAX_LAYERS;

  const tabHasActiveEdits: Record<PanelTab, boolean> = {
    layers: recipe.layers.length > 1,
    adjust: recipe.layers.length > 0,
    color: hasNonDefaultPre(recipe.pre),
    post: hasActivePost(recipe.post),
    mask: Boolean(selectedLayer && selectedLayer.mask.mode !== 'none'),
    crop: hasNonDefaultCrop(recipe.crop),
  };

  return (
    <aside
      aria-label="Console de ajustes"
      className="hidden w-[336px] shrink-0 flex-col border-l border-[var(--border-strong)] bg-[var(--surface-1)] lg:flex xl:w-[356px]"
    >
      <input
        ref={lutInputRef}
        type="file"
        accept=".cube,text/plain"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportLutFile(f);
          e.target.value = '';
        }}
      />

      {/* 6-Cell Hairline Tab Header */}
      <div
        role="tablist"
        aria-label="Seções de ajustes"
        onKeyDown={(e) => {
          const idx = TABS.findIndex((t) => t.id === activeTab);
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            setActiveTab(TABS[(idx + 1) % TABS.length].id);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            setActiveTab(TABS[(idx - 1 + TABS.length) % TABS.length].id);
          }
        }}
        className="grid shrink-0 grid-cols-6 divide-x divide-[var(--border-subtle)] border-b border-[var(--border-strong)] bg-[var(--surface-0)]"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          const hasDot = tabHasActiveEdits[tab.id];
          return (
            <button
              key={tab.id}
              id={`inspector-tab-${tab.id}`}
              type="button"
              role="tab"
              tabIndex={isActive ? 0 : -1}
              aria-selected={isActive}
              aria-controls="inspector-tabpanel"
              onClick={() => setActiveTab(tab.id)}
              className={`relative flex flex-col items-center justify-center gap-1 py-2.5 text-[9.5px] font-semibold tracking-wider uppercase transition ${
                isActive
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--ink-2)] hover:bg-[var(--surface-1)] hover:text-[var(--ink-1)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="font-mono-num">{tab.label}</span>
              {hasDot && (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 h-1.5 w-1.5 bg-[var(--accent)]"
                />
              )}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--accent)]"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Scrollable Hairline Inspector Body */}
      <div
        id="inspector-tabpanel"
        role="tabpanel"
        aria-labelledby={`inspector-tab-${activeTab}`}
        className="studio-scroll flex-1 divide-y divide-[var(--border-subtle)] overflow-y-auto"
      >
        {/* ─── TAB 1: LAYERS STACK & LUT LIBRARY ─────────────────────── */}
        {activeTab === 'layers' && (
          <>
            <div className="flex items-start justify-between gap-2 p-3.5">
              <div>
                <h2 className="text-xs font-semibold tracking-wide text-[var(--ink-1)] uppercase">
                  Pilha de Camadas
                </h2>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--ink-2)]">
                  {studioMode === 'layers'
                    ? 'Empilhe filmes, efeitos e LUTs em qualquer ordem.'
                    : 'Modo Simples: clicar no dock substitui o filtro atual.'}
                </p>
              </div>
              <button
                type="button"
                aria-pressed={studioMode === 'layers'}
                onClick={() => {
                  if (studioMode === 'layers' && recipe.layers.length > 1) {
                    const kept = selectedLayer ? getLayerDisplayName(selectedLayer) : 'camada ativa';
                    setStudioMode('single');
                    onToast(`Modo Simples: mantida apenas "${kept}" (Ctrl+Z restaura todas).`);
                  } else {
                    setStudioMode(studioMode === 'layers' ? 'single' : 'layers');
                  }
                }}
                className={`font-mono-num shrink-0 rounded-[2px] border px-2.5 py-1.5 text-[10px] font-semibold uppercase transition ${
                  studioMode === 'layers'
                    ? 'border-[var(--film-tone)] bg-[#38bdf8]/15 text-[var(--film-tone)]'
                    : 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                }`}
              >
                {studioMode === 'layers' ? 'STACK ON' : 'ATIVAR'}
              </button>
            </div>

            <div className="grid grid-cols-3 divide-x divide-[var(--border-subtle)] bg-[var(--surface-0)]">
              <button
                type="button"
                disabled={atMaxLayers}
                onClick={() => {
                  setStudioMode('layers');
                  setAddLayerArmed(true);
                  setActiveCategory('glitch');
                  onToast(
                    `Empilhar ativo: escolha um efeito no dock abaixo para Camada #${recipe.layers.length + 1}.`
                  );
                }}
                className="font-mono-num flex h-9 items-center justify-center gap-1 text-[10px] font-semibold text-[var(--accent)] uppercase hover:bg-[var(--surface-2)] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>EFEITO</span>
              </button>
              <button
                type="button"
                disabled={atMaxLayers}
                onClick={() => {
                  setStudioMode('layers');
                  setAddLayerArmed(true);
                  setActiveCategory('film');
                  onToast(
                    `Empilhar ativo: escolha uma película no dock abaixo para Camada #${recipe.layers.length + 1}.`
                  );
                }}
                className="font-mono-num flex h-9 items-center justify-center gap-1 text-[10px] font-semibold text-[var(--film-tone)] uppercase hover:bg-[var(--surface-2)] disabled:opacity-40"
              >
                <Film className="h-3.5 w-3.5" aria-hidden="true" />
                <span>35MM</span>
              </button>
              <button
                type="button"
                onClick={() => lutInputRef.current?.click()}
                className="font-mono-num flex h-9 items-center justify-center gap-1 text-[10px] font-semibold text-[var(--lut-tone)] uppercase hover:bg-[var(--surface-2)]"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>.CUBE</span>
              </button>
            </div>

            {studioMode === 'layers' && addLayerArmed && (
              <div className="font-mono-num flex items-center justify-between gap-2 bg-[var(--accent-soft)] px-3 py-2 text-[10px] text-[var(--accent)]">
                <span>
                  {atMaxLayers
                    ? `LIMITE DE ${MAX_LAYERS} CAMADAS ATINGIDO — remova ou use TROCAR no dock.`
                    : `+ EMPILHAR #${recipe.layers.length + 1}: clique em qualquer filtro no dock abaixo`}
                </span>
              </div>
            )}

            {recipe.layers.length === 0 ? (
              <div className="p-4 text-center text-xs text-[var(--ink-2)]">
                Nenhuma camada ativa (RAW). Escolha um estilo no dock abaixo ou clique em{' '}
                <strong className="text-[var(--accent)]">+ EFEITO / + 35MM</strong>.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {[...recipe.layers].reverse().map((layer, revIdx) => {
                  const actualIdx = recipe.layers.length - 1 - revIdx;
                  const isSel = selectedLayer?.id === layer.id;
                  const isSolo = soloLayerId === layer.id;
                  const kindBadge =
                    layer.kind === 'film' ? '35MM' : layer.kind === 'lut' ? 'LUT' : 'FX';
                  const badgeColor =
                    layer.kind === 'film'
                      ? 'text-[var(--film-tone)] border-[var(--film-tone)]/40'
                      : layer.kind === 'lut'
                        ? 'text-[var(--lut-tone)] border-[var(--lut-tone)]/40'
                        : 'text-[var(--accent)] border-[var(--accent-border)]';

                  return (
                    <div
                      key={layer.id}
                      className={`p-3 transition ${
                        isSel ? 'bg-[var(--accent-soft)]' : 'bg-[var(--surface-1)]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-pressed={layer.enabled}
                          onClick={() => toggleLayerEnabled(layer.id)}
                          aria-label={layer.enabled ? 'Ocultar camada' : 'Mostrar camada'}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border border-[var(--border-subtle)] text-[var(--ink-2)] hover:text-[var(--ink-1)]"
                        >
                          {layer.enabled ? (
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5 text-[var(--ink-3)]" aria-hidden="true" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            selectLayer(layer.id);
                            setActiveTab('adjust');
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-num text-[10px] text-[var(--ink-3)]">
                              #{actualIdx + 1}
                            </span>
                            <span
                              className={`font-mono-num border px-1 text-[9px] font-bold ${badgeColor}`}
                            >
                              {kindBadge}
                            </span>
                            <span
                              className={`truncate text-xs font-semibold ${
                                layer.enabled ? 'text-[var(--ink-1)]' : 'text-[var(--ink-3)] line-through'
                              }`}
                            >
                              {getLayerDisplayName(layer)}
                            </span>
                          </div>
                          <div className="font-mono-num mt-0.5 text-[10px] text-[var(--ink-3)]">
                            {Math.round(layer.opacity * 100)}% · {layer.blendMode}
                            {layer.mask.mode !== 'none' ? ` · másc:${layer.mask.mode}` : ''}
                          </div>
                        </button>

                        <button
                          type="button"
                          aria-pressed={isSolo}
                          onClick={() => toggleSoloLayer(layer.id)}
                          title="Solo (isolar esta camada)"
                          aria-label="Isolar camada"
                          className={`font-mono-num flex h-6 w-6 items-center justify-center rounded-[2px] border text-[10px] font-bold ${
                            isSolo
                              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                              : 'border-[var(--border-subtle)] text-[var(--ink-3)] hover:text-[var(--ink-1)]'
                          }`}
                        >
                          S
                        </button>
                      </div>

                      <div className="mt-2 flex items-center justify-between border-t border-[var(--border-subtle)] pt-1.5">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={actualIdx === recipe.layers.length - 1}
                            onClick={() => moveLayer(layer.id, 'up')}
                            aria-label="Mover camada para cima"
                            className="flex h-6 w-6 items-center justify-center text-[var(--ink-2)] hover:text-[var(--ink-1)] disabled:opacity-25"
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={actualIdx === 0}
                            onClick={() => moveLayer(layer.id, 'down')}
                            aria-label="Mover camada para baixo"
                            className="flex h-6 w-6 items-center justify-center text-[var(--ink-2)] hover:text-[var(--ink-1)] disabled:opacity-25"
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              if (!duplicateLayer(layer.id)) {
                                onToast(`Limite de ${MAX_LAYERS} camadas atingido.`);
                              }
                            }}
                            aria-label="Duplicar camada"
                            className="flex h-6 w-6 items-center justify-center text-[var(--ink-2)] hover:text-[var(--ink-1)]"
                          >
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeLayer(layer.id)}
                            aria-label="Remover camada"
                            className="flex h-6 w-6 items-center justify-center text-[var(--ink-2)] hover:text-[var(--danger-tone)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Persistent IndexedDB .cube LUT Library */}
            <div className="space-y-2.5 p-3.5">
              <div className="flex items-center justify-between">
                <span className="font-mono-num text-[10px] font-semibold tracking-wider text-[var(--ink-3)] uppercase">
                  BIBLIOTECA LUT 3D ({luts.length})
                </span>
                <button
                  type="button"
                  onClick={() => lutInputRef.current?.click()}
                  className="font-mono-num flex h-7 items-center gap-1 rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-0)] px-2 text-[10px] text-[var(--ink-1)] uppercase hover:border-[var(--ink-2)]"
                >
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  <span>IMPORTAR</span>
                </button>
              </div>
              {luts.length === 0 ? (
                <p className="text-[11px] text-[var(--ink-3)]">
                  LUTs <code className="font-mono-num text-[var(--ink-2)]">.cube</code> importadas
                  ficam salvas localmente no IndexedDB para uso offline.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-strong)] bg-[var(--surface-0)]">
                  {luts.map((lut) => (
                    <div key={lut.id} className="flex items-center justify-between gap-2 px-2.5 py-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (!addLutLayer(lut.id, lut.name, true)) {
                            onToast(`Limite de ${MAX_LAYERS} camadas atingido.`);
                          }
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate text-xs font-medium text-[var(--lut-tone)]">
                          {lut.name}
                        </div>
                        <div className="font-mono-num text-[10px] text-[var(--ink-3)]">
                          {lut.size}³ · clique para empilhar
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteLut(lut.id)}
                        aria-label={`Excluir LUT ${lut.name}`}
                        className="flex h-7 w-7 items-center justify-center text-[var(--ink-3)] hover:text-[var(--danger-tone)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {/* ─── TAB 2: ACTIVE LAYER ADJUSTMENTS ───────────────────────── */}
        {activeTab === 'adjust' && (
          <>
            {selectedLayer ? (
              <>
                <div className="flex items-start justify-between gap-2 p-3.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-xs font-semibold tracking-wide text-[var(--ink-1)] uppercase">
                        {getLayerDisplayName(selectedLayer)}
                      </h2>
                      <span className="font-mono-num border border-[var(--border-strong)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--ink-2)] uppercase">
                        {selectedLayer.kind === 'film'
                          ? '35MM'
                          : selectedLayer.kind === 'lut'
                            ? 'LUT 3D'
                            : 'FX'}
                      </span>
                    </div>
                    {selectedLayer.kind === 'effect' && selectedLayer.effectId && (
                      <p className="mt-1 text-[11px] leading-relaxed text-[var(--ink-2)]">
                        {getEffectById(selectedLayer.effectId)?.description}
                      </p>
                    )}
                    {selectedLayer.kind === 'film' && selectedLayer.film && (
                      <p className="mt-1 text-[11px] leading-relaxed text-[var(--ink-2)]">
                        {getFilmStockById(selectedLayer.film.stock).description}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {selectedLayer.kind === 'film' &&
                      selectedLayer.film &&
                      selectedLayer.film.stock !== 'none' && (() => {
                        const stockId = selectedLayer.film.stock;
                        const isFav = favoriteFilms.includes(stockId);
                        return (
                          <button
                            type="button"
                            aria-pressed={isFav}
                            onClick={() => toggleFavoriteFilm(stockId)}
                            title={isFav ? 'Remover dos favoritos' : 'Favoritar película'}
                            aria-label={isFav ? 'Remover dos favoritos' : 'Favoritar película'}
                            className={`flex h-7 w-7 items-center justify-center rounded-[2px] border transition ${
                              isFav
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                : 'border-[var(--border-strong)] text-[var(--ink-2)] hover:text-[var(--accent)]'
                            }`}
                          >
                            <Star
                              className="h-3.5 w-3.5"
                              fill={isFav ? 'currentColor' : 'none'}
                              aria-hidden="true"
                            />
                          </button>
                        );
                      })()}
                    <button
                      type="button"
                      onClick={() => resetLayerParams(selectedLayer.id)}
                      title="Resetar esta camada"
                      aria-label="Resetar esta camada"
                      className="flex h-7 w-7 items-center justify-center rounded-[2px] border border-[var(--border-strong)] text-[var(--ink-2)] hover:text-[var(--ink-1)]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Featured Signature TickDial for Opacity + Blend Mode */}
                <div className="divide-y divide-[var(--border-subtle)]">
                  <TickDial
                    code="MIX"
                    label="Opacidade da Camada"
                    value={selectedLayer.opacity}
                    min={0}
                    max={1}
                    step={0.01}
                    defaultValue={1}
                    onStartDrag={commitSnapshot}
                    onChange={(opacity) => updateLayer(selectedLayer.id, { opacity })}
                  />
                  <div className="p-3.5">
                    <SelectRow
                      label="Modo de Mesclagem"
                      value={selectedLayer.blendMode}
                      options={BLEND_OPTIONS}
                      onChange={(v) =>
                        updateLayer(selectedLayer.id, { blendMode: v as BlendMode }, true)
                      }
                    />
                  </div>
                </div>

                {selectedLayer.kind === 'effect' &&
                  selectedLayer.effectId &&
                  (() => {
                    const fxDef = getEffectById(selectedLayer.effectId);
                    if (!fxDef) return null;
                    const params = selectedLayer.effectParams ?? {};
                    return (
                      <div className="space-y-3.5 p-3.5">
                        {fxDef.params
                          .filter((p) => !p.visibleWhen || p.visibleWhen(params))
                          .map((p) => {
                            const val = params[p.key] ?? p.defaultValue;
                            if (p.type === 'slider') {
                              return (
                                <SliderRow
                                  key={p.key}
                                  label={p.label}
                                  value={Number(val)}
                                  min={p.min ?? 0}
                                  max={p.max ?? 1}
                                  step={p.step ?? 0.01}
                                  unit={p.unit}
                                  defaultValue={Number(p.defaultValue)}
                                  onStartDrag={commitSnapshot}
                                  onChange={(v) => updateLayerParam(selectedLayer.id, p.key, v)}
                                />
                              );
                            }
                            if (p.type === 'select' && p.options) {
                              return (
                                <SelectRow
                                  key={p.key}
                                  label={p.label}
                                  value={String(val)}
                                  options={p.options}
                                  onChange={(v) => {
                                    commitSnapshot();
                                    updateLayerParam(selectedLayer.id, p.key, v);
                                  }}
                                />
                              );
                            }
                            if (p.type === 'toggle') {
                              return (
                                <ToggleRow
                                  key={p.key}
                                  label={p.label}
                                  checked={Boolean(val)}
                                  onChange={(checked) => {
                                    commitSnapshot();
                                    updateLayerParam(selectedLayer.id, p.key, checked);
                                  }}
                                />
                              );
                            }
                            if (p.type === 'color') {
                              return (
                                <ColorRow
                                  key={p.key}
                                  label={p.label}
                                  value={String(val)}
                                  onStartEdit={commitSnapshot}
                                  onChange={(hex) => updateLayerParam(selectedLayer.id, p.key, hex)}
                                />
                              );
                            }
                            return null;
                          })}
                      </div>
                    );
                  })()}

                {selectedLayer.kind === 'film' &&
                  selectedLayer.film &&
                  (() => {
                    const film = selectedLayer.film;
                    const stockDef = getFilmStockById(film.stock);
                    const favSet = new Set(favoriteFilms);
                    const filteredStocks = filterFilmStocks(
                      activeFilmFamily,
                      favoriteFilms,
                      false,
                      filmQuery
                    );
                    return (
                      <>
                        {/* Family Filter Strip + Search inside Inspector */}
                        <div className="flex items-center justify-between bg-[var(--surface-0)] px-2.5 pt-2 pb-1">
                          <span className="font-mono-num text-[9.5px] font-semibold tracking-wider text-[var(--ink-3)] uppercase">
                            TROCAR PELÍCULA · CAMADA #
                            {recipe.layers.findIndex((l) => l.id === selectedLayer.id) + 1}
                          </span>
                          {!atMaxLayers && (
                            <button
                              type="button"
                              onClick={() => {
                                setStudioMode('layers');
                                setAddLayerArmed(true);
                                setActiveCategory('film');
                                setActiveTab('layers');
                                onToast(
                                  `Escolha outra película no dock abaixo para Camada #${recipe.layers.length + 1}.`
                                );
                              }}
                              className="font-mono-num text-[9.5px] font-semibold text-[var(--film-tone)] uppercase hover:underline"
                            >
                              + EMPILHAR OUTRA
                            </button>
                          )}
                        </div>
                        <div className="bg-[var(--surface-0)] px-2.5 pt-1">
                          <div className="relative flex items-center">
                            <Search
                              className="pointer-events-none absolute left-2 h-3 w-3 text-[var(--ink-3)]"
                              aria-hidden="true"
                            />
                            <input
                              type="search"
                              value={filmQuery}
                              onChange={(e) => setFilmQuery(e.target.value)}
                              placeholder="Buscar película (ex: Portra, Fuji, IR)..."
                              aria-label="Buscar película no painel"
                              className="font-mono-num h-7 w-full rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-1)] pr-6 pl-6 text-[10px] text-[var(--ink-1)] placeholder:text-[var(--ink-3)] focus:border-[var(--accent)] focus:outline-none"
                            />
                            {filmQuery && (
                              <button
                                type="button"
                                onClick={() => setFilmQuery('')}
                                aria-label="Limpar busca de película"
                                className="absolute right-1.5 flex h-4 w-4 items-center justify-center text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                              >
                                <X className="h-3 w-3" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="dock-scroll flex items-center gap-1 overflow-x-auto bg-[var(--surface-0)] px-2.5 py-1.5">
                          {FILM_FAMILIES.map((fam) => {
                            const active = !filmQuery.trim() && activeFilmFamily === fam.id;
                            return (
                              <button
                                key={fam.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => {
                                  setFilmQuery('');
                                  setActiveFilmFamily(fam.id);
                                }}
                                className={`font-mono-num shrink-0 rounded-[2px] border px-2 py-0.5 text-[9.5px] font-semibold tracking-wider uppercase transition ${
                                  active
                                    ? 'border-[var(--film-tone)] bg-[#38bdf8]/15 text-[var(--film-tone)]'
                                    : 'border-transparent text-[var(--ink-2)] hover:border-[var(--border-subtle)] hover:text-[var(--ink-1)]'
                                }`}
                              >
                                {fam.shortLabel}
                                {fam.id === 'favorites' && favoriteFilms.length > 0
                                  ? ` ${favoriteFilms.length}`
                                  : ''}
                              </button>
                            );
                          })}
                        </div>

                        {filteredStocks.length === 0 ? (
                          <div className="bg-[var(--surface-0)] p-3.5 text-center text-[11px] text-[var(--ink-2)]">
                            {filmQuery.trim()
                              ? `Nenhuma película encontrada para "${filmQuery.trim()}".`
                              : 'Nenhum filme favoritado ainda. Clique na ★ no topo para salvar esta película.'}
                          </div>
                        ) : (
                          <div className="studio-scroll grid max-h-[256px] grid-cols-2 gap-px overflow-y-auto bg-[var(--border-subtle)]">
                            {filteredStocks.map((stock) => {
                              const isSel = film.stock === stock.id;
                              const isFav = favSet.has(stock.id);
                              return (
                                <button
                                  key={stock.id}
                                  type="button"
                                  aria-pressed={isSel}
                                  onClick={() => changeFilmLayerStock(selectedLayer.id, stock.id)}
                                  className={`flex items-center justify-between gap-2 px-2.5 py-2 text-left transition ${
                                    isSel
                                      ? 'bg-[var(--accent-soft)] text-[var(--ink-1)]'
                                      : 'bg-[var(--surface-0)] text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1">
                                      <span
                                        className={`font-mono-num truncate text-[10.5px] font-semibold uppercase ${
                                          isSel ? 'text-[var(--accent)]' : 'text-[var(--ink-1)]'
                                        }`}
                                      >
                                        {stock.shortName}
                                      </span>
                                      {isFav && (
                                        <Star
                                          className="h-2.5 w-2.5 shrink-0 text-[var(--accent)]"
                                          fill="currentColor"
                                          aria-hidden="true"
                                        />
                                      )}
                                    </div>
                                    <div className="truncate text-[9.5px] text-[var(--ink-3)]">
                                      {stock.era}
                                    </div>
                                  </div>
                                  <div className="flex shrink-0 gap-0.5">
                                    {stock.swatch.map((c, i) => (
                                      <span
                                        key={i}
                                        className="h-3 w-1.5"
                                        style={{ background: c }}
                                      />
                                    ))}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        <div className="space-y-3 p-3.5">
                          <SliderRow
                            label="Contraste de Curva S"
                            value={film.contrast}
                            min={-0.4}
                            max={0.85}
                            step={0.01}
                            defaultValue={stockDef.defaultContrast}
                            onStartDrag={commitSnapshot}
                            onChange={(contrast) => updateLayerFilm(selectedLayer.id, { contrast })}
                          />
                          <SliderRow
                            label="Highlight Roll-off"
                            value={film.highlightRolloff}
                            min={0}
                            max={1}
                            step={0.02}
                            defaultValue={stockDef.defaultRolloff}
                            onStartDrag={commitSnapshot}
                            onChange={(highlightRolloff) =>
                              updateLayerFilm(selectedLayer.id, { highlightRolloff })
                            }
                          />
                          <SliderRow
                            label="Fade (Pretos Levantados)"
                            value={film.fade}
                            min={0}
                            max={0.3}
                            step={0.005}
                            defaultValue={stockDef.defaultFade}
                            onStartDrag={commitSnapshot}
                            onChange={(fade) => updateLayerFilm(selectedLayer.id, { fade })}
                          />
                          <SliderRow
                            label="Halation da Película"
                            value={film.halation}
                            min={0}
                            max={1.3}
                            step={0.02}
                            defaultValue={stockDef.halationHint ?? 0}
                            onStartDrag={commitSnapshot}
                            onChange={(halation) => updateLayerFilm(selectedLayer.id, { halation })}
                          />
                          <SliderRow
                            label="Calor / Balanço"
                            value={film.warmth}
                            min={-0.6}
                            max={0.6}
                            step={0.02}
                            defaultValue={0}
                            onStartDrag={commitSnapshot}
                            onChange={(warmth) => updateLayerFilm(selectedLayer.id, { warmth })}
                          />
                          {!stockDef.monochromeWeights && (
                            <SliderRow
                              label="Saturação de Emulsão"
                              value={film.saturation}
                              min={-0.8}
                              max={0.8}
                              step={0.02}
                              defaultValue={stockDef.defaultSaturation}
                              onStartDrag={commitSnapshot}
                              onChange={(saturation) =>
                                updateLayerFilm(selectedLayer.id, { saturation })
                              }
                            />
                          )}
                        </div>

                        {film.stock === 'split-tone' && (
                          <div className="space-y-3 bg-[var(--surface-0)] p-3.5">
                            <div className="font-mono-num text-[10px] font-semibold tracking-wider text-[var(--film-tone)] uppercase">
                              SPLIT-TONE LAB
                            </div>
                            <SliderRow
                              label="Matiz das Sombras"
                              value={film.shadowHue}
                              min={0}
                              max={360}
                              step={1}
                              unit="°"
                              defaultValue={215}
                              onStartDrag={commitSnapshot}
                              onChange={(shadowHue) => updateLayerFilm(selectedLayer.id, { shadowHue })}
                            />
                            <SliderRow
                              label="Força nas Sombras"
                              value={film.shadowStrength}
                              min={0}
                              max={1}
                              step={0.02}
                              defaultValue={0.35}
                              onStartDrag={commitSnapshot}
                              onChange={(shadowStrength) =>
                                updateLayerFilm(selectedLayer.id, { shadowStrength })
                              }
                            />
                            <SliderRow
                              label="Matiz das Altas Luzes"
                              value={film.highlightHue}
                              min={0}
                              max={360}
                              step={1}
                              unit="°"
                              defaultValue={38}
                              onStartDrag={commitSnapshot}
                              onChange={(highlightHue) =>
                                updateLayerFilm(selectedLayer.id, { highlightHue })
                              }
                            />
                            <SliderRow
                              label="Força nas Altas Luzes"
                              value={film.highlightStrength}
                              min={0}
                              max={1}
                              step={0.02}
                              defaultValue={0.3}
                              onStartDrag={commitSnapshot}
                              onChange={(highlightStrength) =>
                                updateLayerFilm(selectedLayer.id, { highlightStrength })
                              }
                            />
                          </div>
                        )}

                        {stockDef.isDigicam && (
                          <div className="space-y-3 bg-[var(--surface-0)] p-3.5">
                            <div className="font-mono-num text-[10px] font-semibold tracking-wider text-[var(--accent)] uppercase">
                              SENSOR CCD / LO-FI
                            </div>
                            <SliderRow
                              label="Micro-Nitidez Digital"
                              value={film.ccdSharpness}
                              min={0}
                              max={1}
                              step={0.02}
                              defaultValue={stockDef.defaultCcdSharpness ?? 0.45}
                              onStartDrag={commitSnapshot}
                              onChange={(ccdSharpness) =>
                                updateLayerFilm(selectedLayer.id, { ccdSharpness })
                              }
                            />
                            <SliderRow
                              label="Bloom de Flash CCD"
                              value={film.ccdBloom}
                              min={0}
                              max={1}
                              step={0.02}
                              defaultValue={stockDef.defaultCcdBloom ?? 0.35}
                              onStartDrag={commitSnapshot}
                              onChange={(ccdBloom) => updateLayerFilm(selectedLayer.id, { ccdBloom })}
                            />
                          </div>
                        )}
                      </>
                    );
                  })()}

                <div className="p-3.5">
                  <button
                    type="button"
                    onClick={() => {
                      setStudioMode('layers');
                      setAddLayerArmed(true);
                      setActiveTab('layers');
                    }}
                    className="font-mono-num flex h-9 w-full items-center justify-center gap-1.5 rounded-[2px] border border-dashed border-[var(--border-strong)] bg-[var(--surface-0)] text-[10px] font-semibold tracking-wider text-[var(--ink-1)] uppercase transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                  >
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>+ EMPILHAR OUTRA CAMADA</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="p-5 text-center">
                <Sparkles className="mx-auto h-5 w-5 text-[var(--ink-3)]" aria-hidden="true" />
                <p className="font-mono-num mt-2 text-xs font-semibold text-[var(--ink-1)] uppercase">
                  FOTO LIMPA (RAW)
                </p>
                <p className="mt-1 text-[11px] text-[var(--ink-2)]">
                  Escolha um efeito ou película na barra inferior — ou ative o{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setStudioMode('layers');
                      setActiveTab('layers');
                    }}
                    className="font-semibold text-[var(--accent)] hover:underline"
                  >
                    Modo Camadas
                  </button>{' '}
                  para empilhar vários.
                </p>
              </div>
            )}
          </>
        )}

        {/* ─── TAB 3: DARKROOM COLOR ─────────────────────────────────── */}
        {activeTab === 'color' && (
          <>
            <div className="flex items-center justify-between p-3.5">
              <h2 className="text-xs font-semibold tracking-wide text-[var(--ink-1)] uppercase">
                Darkroom Base
              </h2>
              <button
                type="button"
                onClick={resetPre}
                aria-label="Resetar ajustes de cor"
                className="font-mono-num flex h-7 items-center gap-1 rounded-[2px] border border-[var(--border-strong)] px-2 text-[10px] text-[var(--ink-2)] uppercase hover:text-[var(--ink-1)]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>RESET</span>
              </button>
            </div>
            <TickDial
              code="EXP"
              label="Exposição"
              value={recipe.pre.exposure}
              min={-2}
              max={2}
              step={0.05}
              unit=" EV"
              defaultValue={DEFAULT_PRE.exposure}
              onStartDrag={commitSnapshot}
              onChange={(exposure) => updatePre({ exposure })}
            />
            <div className="space-y-3.5 p-3.5">
              <SliderRow
                label="Contraste"
                value={recipe.pre.contrast}
                min={-80}
                max={100}
                step={1}
                defaultValue={DEFAULT_PRE.contrast}
                onStartDrag={commitSnapshot}
                onChange={(contrast) => updatePre({ contrast })}
              />
              <SliderRow
                label="Altas Luzes (Highlights)"
                value={recipe.pre.highlights}
                min={-100}
                max={100}
                step={1}
                defaultValue={DEFAULT_PRE.highlights}
                onStartDrag={commitSnapshot}
                onChange={(highlights) => updatePre({ highlights })}
              />
              <SliderRow
                label="Sombras (Shadows)"
                value={recipe.pre.shadows}
                min={-100}
                max={100}
                step={1}
                defaultValue={DEFAULT_PRE.shadows}
                onStartDrag={commitSnapshot}
                onChange={(shadows) => updatePre({ shadows })}
              />
              <SliderRow
                label="Gama"
                value={recipe.pre.gamma}
                min={0.36}
                max={2.4}
                step={0.02}
                defaultValue={DEFAULT_PRE.gamma}
                onStartDrag={commitSnapshot}
                onChange={(gamma) => updatePre({ gamma })}
              />
              <SliderRow
                label="Vibrance"
                value={recipe.pre.vibrance}
                min={-100}
                max={100}
                step={1}
                defaultValue={DEFAULT_PRE.vibrance}
                onStartDrag={commitSnapshot}
                onChange={(vibrance) => updatePre({ vibrance })}
              />
              <SliderRow
                label="Saturação"
                value={recipe.pre.saturation}
                min={-100}
                max={100}
                step={1}
                defaultValue={DEFAULT_PRE.saturation}
                onStartDrag={commitSnapshot}
                onChange={(saturation) => updatePre({ saturation })}
              />
              <SliderRow
                label="Matiz (Hue)"
                value={recipe.pre.hue}
                min={-180}
                max={180}
                step={1}
                unit="°"
                defaultValue={DEFAULT_PRE.hue}
                onStartDrag={commitSnapshot}
                onChange={(hue) => updatePre({ hue })}
              />
              <SliderRow
                label="Temperatura"
                value={recipe.pre.temperature}
                min={-100}
                max={100}
                step={1}
                defaultValue={DEFAULT_PRE.temperature}
                onStartDrag={commitSnapshot}
                onChange={(temperature) => updatePre({ temperature })}
              />
              <SliderRow
                label="Tint (Verde ↔ Magenta)"
                value={recipe.pre.tint}
                min={-100}
                max={100}
                step={1}
                defaultValue={DEFAULT_PRE.tint}
                onStartDrag={commitSnapshot}
                onChange={(tint) => updatePre({ tint })}
              />
              <SliderRow
                label="Nitidez"
                value={recipe.pre.sharpen}
                min={0}
                max={100}
                step={1}
                defaultValue={DEFAULT_PRE.sharpen}
                onStartDrag={commitSnapshot}
                onChange={(sharpen) => updatePre({ sharpen })}
              />
              <SliderRow
                label="Desfoque Base"
                value={recipe.pre.blur}
                min={0}
                max={8}
                step={0.1}
                defaultValue={DEFAULT_PRE.blur}
                onStartDrag={commitSnapshot}
                onChange={(blur) => updatePre({ blur })}
              />
              <ToggleRow
                label="Inverter Negativo"
                checked={recipe.pre.invert}
                onChange={(invert) => {
                  commitSnapshot();
                  updatePre({ invert });
                }}
              />
            </div>
          </>
        )}

        {/* ─── TAB 4: GLOBAL POST-PROCESSING ─────────────────────────── */}
        {activeTab === 'post' && (
          <>
            <div className="flex items-center justify-between p-3.5">
              <h2 className="text-xs font-semibold tracking-wide text-[var(--ink-1)] uppercase">
                Acabamento Global
              </h2>
              <button
                type="button"
                onClick={resetPost}
                aria-label="Resetar acabamento global"
                className="font-mono-num flex h-7 items-center gap-1 rounded-[2px] border border-[var(--border-strong)] px-2 text-[10px] text-[var(--ink-2)] uppercase hover:text-[var(--ink-1)]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>RESET</span>
              </button>
            </div>

            <PostSection
              title="Halation 35mm"
              subtitle="Halo avermelhado nas luzes fortes"
              enabled={recipe.post.halationEnabled}
              onToggle={(halationEnabled) => {
                commitSnapshot();
                updatePost({ halationEnabled });
              }}
            >
              <SliderRow
                label="Intensidade"
                value={recipe.post.halationIntensity}
                min={0}
                max={1.4}
                step={0.02}
                defaultValue={DEFAULT_POST.halationIntensity}
                onStartDrag={commitSnapshot}
                onChange={(halationIntensity) => updatePost({ halationIntensity })}
              />
              <SliderRow
                label="Limiar de Luz"
                value={recipe.post.halationThreshold}
                min={0.35}
                max={0.95}
                step={0.02}
                defaultValue={DEFAULT_POST.halationThreshold}
                onStartDrag={commitSnapshot}
                onChange={(halationThreshold) => updatePost({ halationThreshold })}
              />
              <SliderRow
                label="Raio"
                value={recipe.post.halationRadius}
                min={2}
                max={24}
                step={1}
                defaultValue={DEFAULT_POST.halationRadius}
                onStartDrag={commitSnapshot}
                onChange={(halationRadius) => updatePost({ halationRadius })}
              />
            </PostSection>

            <PostSection
              title="Bloom / Glow"
              subtitle="Difusão luminosa cinematográfica"
              enabled={recipe.post.bloomEnabled}
              onToggle={(bloomEnabled) => {
                commitSnapshot();
                updatePost({ bloomEnabled });
              }}
            >
              <SliderRow
                label="Intensidade"
                value={recipe.post.bloomIntensity}
                min={0}
                max={1.8}
                step={0.02}
                defaultValue={DEFAULT_POST.bloomIntensity}
                onStartDrag={commitSnapshot}
                onChange={(bloomIntensity) => updatePost({ bloomIntensity })}
              />
              <SliderRow
                label="Limiar"
                value={recipe.post.bloomThreshold}
                min={0.1}
                max={0.92}
                step={0.02}
                defaultValue={DEFAULT_POST.bloomThreshold}
                onStartDrag={commitSnapshot}
                onChange={(bloomThreshold) => updatePost({ bloomThreshold })}
              />
              <SliderRow
                label="Raio"
                value={recipe.post.bloomRadius}
                min={2}
                max={24}
                step={1}
                defaultValue={DEFAULT_POST.bloomRadius}
                onStartDrag={commitSnapshot}
                onChange={(bloomRadius) => updatePost({ bloomRadius })}
              />
            </PostSection>

            <PostSection
              title="Grão de Filme"
              subtitle="Textura de prata ponderada por luminância"
              enabled={recipe.post.grainEnabled}
              onToggle={(grainEnabled) => {
                commitSnapshot();
                updatePost({ grainEnabled });
              }}
            >
              <SliderRow
                label="Intensidade"
                value={recipe.post.grainIntensity}
                min={0.02}
                max={0.85}
                step={0.01}
                defaultValue={DEFAULT_POST.grainIntensity}
                onStartDrag={commitSnapshot}
                onChange={(grainIntensity) => updatePost({ grainIntensity })}
              />
              <SliderRow
                label="Tamanho do Grão"
                value={recipe.post.grainSize}
                min={0.6}
                max={3.5}
                step={0.05}
                defaultValue={DEFAULT_POST.grainSize}
                onStartDrag={commitSnapshot}
                onChange={(grainSize) => updatePost({ grainSize })}
              />
              <SliderRow
                label="Seed do Grão"
                value={recipe.post.grainSeed}
                min={1}
                max={50}
                step={1}
                defaultValue={DEFAULT_POST.grainSeed}
                onStartDrag={commitSnapshot}
                onChange={(grainSeed) => updatePost({ grainSeed })}
              />
              <ToggleRow
                label="Grão Cromático (Cor)"
                checked={recipe.post.grainColor}
                onChange={(grainColor) => {
                  commitSnapshot();
                  updatePost({ grainColor });
                }}
              />
            </PostSection>

            <PostSection
              title="Aberração Cromática"
              subtitle="Deslocamento óptico R/G/B"
              enabled={recipe.post.chromaticEnabled}
              onToggle={(chromaticEnabled) => {
                commitSnapshot();
                updatePost({ chromaticEnabled });
              }}
            >
              <SliderRow
                label="Deslocamento"
                value={recipe.post.chromaticOffset}
                min={0.5}
                max={30}
                step={0.5}
                defaultValue={DEFAULT_POST.chromaticOffset}
                onStartDrag={commitSnapshot}
                onChange={(chromaticOffset) => updatePost({ chromaticOffset })}
              />
              <ToggleRow
                label="Modo Radial (Bordas da Lente)"
                checked={recipe.post.chromaticRadial}
                onChange={(chromaticRadial) => {
                  commitSnapshot();
                  updatePost({ chromaticRadial });
                }}
              />
            </PostSection>

            <PostSection
              title="Scanlines & CRT"
              subtitle="Linhas de tubo e curvatura"
              enabled={recipe.post.scanlinesEnabled}
              onToggle={(scanlinesEnabled) => {
                commitSnapshot();
                updatePost({ scanlinesEnabled });
              }}
            >
              <SliderRow
                label="Opacidade"
                value={recipe.post.scanlinesOpacity}
                min={0.02}
                max={0.8}
                step={0.02}
                defaultValue={DEFAULT_POST.scanlinesOpacity}
                onStartDrag={commitSnapshot}
                onChange={(scanlinesOpacity) => updatePost({ scanlinesOpacity })}
              />
              <SliderRow
                label="Espaçamento"
                value={recipe.post.scanlinesSpacing}
                min={2}
                max={14}
                step={1}
                defaultValue={DEFAULT_POST.scanlinesSpacing}
                onStartDrag={commitSnapshot}
                onChange={(scanlinesSpacing) => updatePost({ scanlinesSpacing })}
              />
              <SliderRow
                label="Curvatura CRT"
                value={recipe.post.crtCurve}
                min={0}
                max={0.32}
                step={0.01}
                defaultValue={DEFAULT_POST.crtCurve}
                onStartDrag={commitSnapshot}
                onChange={(crtCurve) => updatePost({ crtCurve })}
              />
            </PostSection>

            <PostSection
              title="Vinheta Óptica"
              subtitle="Escurecimento suave das bordas"
              enabled={recipe.post.vignetteEnabled}
              onToggle={(vignetteEnabled) => {
                commitSnapshot();
                updatePost({ vignetteEnabled });
              }}
            >
              <SliderRow
                label="Intensidade"
                value={recipe.post.vignetteIntensity}
                min={0.05}
                max={0.95}
                step={0.02}
                defaultValue={DEFAULT_POST.vignetteIntensity}
                onStartDrag={commitSnapshot}
                onChange={(vignetteIntensity) => updatePost({ vignetteIntensity })}
              />
              <SliderRow
                label="Abertura"
                value={recipe.post.vignetteRadius}
                min={0.15}
                max={0.9}
                step={0.02}
                defaultValue={DEFAULT_POST.vignetteRadius}
                onStartDrag={commitSnapshot}
                onChange={(vignetteRadius) => updatePost({ vignetteRadius })}
              />
            </PostSection>
          </>
        )}

        {/* ─── TAB 5: PER-LAYER SPATIAL + LUMINANCE MASK ─────────────── */}
        {activeTab === 'mask' && (
          <>
            {selectedLayer ? (
              <>
                <div className="flex items-start justify-between gap-2 p-3.5">
                  <div>
                    <h2 className="text-xs font-semibold tracking-wide text-[var(--ink-1)] uppercase">
                      Máscara · {getLayerDisplayName(selectedLayer)}
                    </h2>
                    <p className="mt-1 text-[11px] text-[var(--ink-2)]">
                      Restrinja esta camada por área (arraste a mira + na foto) ou por luz.
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Resetar máscara"
                    title="Resetar máscara"
                    onClick={() => resetLayerMask(selectedLayer.id)}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border border-[var(--border-strong)] text-[var(--ink-2)] hover:text-[var(--ink-1)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="grid grid-cols-4 divide-x divide-[var(--border-subtle)] bg-[var(--surface-0)]">
                  {(
                    [
                      { id: 'none', label: 'OFF' },
                      { id: 'radial', label: 'RADIAL' },
                      { id: 'linear', label: 'LINEAR' },
                      { id: 'luma', label: 'LUZ' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={selectedLayer.mask.mode === m.id}
                      onClick={() => {
                        commitSnapshot();
                        updateLayerMask(selectedLayer.id, { mode: m.id });
                      }}
                      className={`font-mono-num h-9 text-[10px] font-semibold uppercase transition ${
                        selectedLayer.mask.mode === m.id
                          ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                          : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {selectedLayer.mask.mode !== 'none' && (
                  <div className="space-y-3.5 p-3.5">
                    <ToggleRow
                      label="Inverter Máscara"
                      description="Troca a área limpa pela área afetada"
                      checked={selectedLayer.mask.invert}
                      onChange={(invert) => {
                        commitSnapshot();
                        updateLayerMask(selectedLayer.id, { invert });
                      }}
                    />

                    {(selectedLayer.mask.mode === 'radial' ||
                      selectedLayer.mask.mode === 'linear') && (
                      <>
                        <SliderRow
                          label="Centro X"
                          value={selectedLayer.mask.centerX}
                          min={0}
                          max={1}
                          step={0.01}
                          defaultValue={DEFAULT_MASK.centerX}
                          onStartDrag={commitSnapshot}
                          onChange={(centerX) => updateLayerMask(selectedLayer.id, { centerX })}
                        />
                        <SliderRow
                          label="Centro Y"
                          value={selectedLayer.mask.centerY}
                          min={0}
                          max={1}
                          step={0.01}
                          defaultValue={DEFAULT_MASK.centerY}
                          onStartDrag={commitSnapshot}
                          onChange={(centerY) => updateLayerMask(selectedLayer.id, { centerY })}
                        />
                      </>
                    )}

                    {selectedLayer.mask.mode === 'radial' && (
                      <SliderRow
                        label="Raio Limpo"
                        value={selectedLayer.mask.radius}
                        min={0.05}
                        max={0.95}
                        step={0.01}
                        defaultValue={DEFAULT_MASK.radius}
                        onStartDrag={commitSnapshot}
                        onChange={(radius) => updateLayerMask(selectedLayer.id, { radius })}
                      />
                    )}

                    {selectedLayer.mask.mode === 'linear' && (
                      <SliderRow
                        label="Ângulo do Corte"
                        value={selectedLayer.mask.angle}
                        min={0}
                        max={360}
                        step={1}
                        unit="°"
                        defaultValue={DEFAULT_MASK.angle}
                        onStartDrag={commitSnapshot}
                        onChange={(angle) => updateLayerMask(selectedLayer.id, { angle })}
                      />
                    )}

                    {selectedLayer.mask.mode === 'luma' && (
                      <>
                        <SliderRow
                          label="Luminância Mínima"
                          value={selectedLayer.mask.lumaMin}
                          min={0}
                          max={1}
                          step={0.01}
                          defaultValue={DEFAULT_MASK.lumaMin}
                          onStartDrag={commitSnapshot}
                          onChange={(lumaMin) => updateLayerMask(selectedLayer.id, { lumaMin })}
                        />
                        <SliderRow
                          label="Luminância Máxima"
                          value={selectedLayer.mask.lumaMax}
                          min={0}
                          max={1}
                          step={0.01}
                          defaultValue={DEFAULT_MASK.lumaMax}
                          onStartDrag={commitSnapshot}
                          onChange={(lumaMax) => updateLayerMask(selectedLayer.id, { lumaMax })}
                        />
                      </>
                    )}

                    <SliderRow
                      label="Suavidade (Feather)"
                      value={selectedLayer.mask.feather}
                      min={0.01}
                      max={0.8}
                      step={0.01}
                      defaultValue={DEFAULT_MASK.feather}
                      onStartDrag={commitSnapshot}
                      onChange={(feather) => updateLayerMask(selectedLayer.id, { feather })}
                    />
                  </div>
                )}
              </>
            ) : (
              <p className="p-5 text-center text-xs text-[var(--ink-2)]">
                Selecione ou adicione uma camada para aplicar máscara.
              </p>
            )}
          </>
        )}

        {/* ─── TAB 6: CROP, ROTATE & PAN ─────────────────────────────── */}
        {activeTab === 'crop' && (
          <>
            <div className="flex items-center justify-between p-3.5">
              <h2 className="text-xs font-semibold tracking-wide text-[var(--ink-1)] uppercase">
                Enquadramento
              </h2>
              <button
                type="button"
                onClick={resetCrop}
                aria-label="Resetar enquadramento"
                className="font-mono-num flex h-7 items-center gap-1 rounded-[2px] border border-[var(--border-strong)] px-2 text-[10px] text-[var(--ink-2)] uppercase hover:text-[var(--ink-1)]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>RESET</span>
              </button>
            </div>

            <div className="space-y-2 p-3.5">
              <span className="font-mono-num text-[10px] font-semibold tracking-wider text-[var(--ink-3)] uppercase">
                PROPORÇÃO
              </span>
              <div className="grid grid-cols-4 gap-px bg-[var(--border-subtle)] border border-[var(--border-strong)]">
                {ASPECT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={recipe.crop.aspect === opt.id}
                    onClick={() => {
                      commitSnapshot();
                      updateCrop({ aspect: opt.id });
                    }}
                    className={`font-mono-num py-2 text-[10px] font-semibold uppercase transition ${
                      recipe.crop.aspect === opt.id
                        ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                        : 'bg-[var(--surface-0)] text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <TickDial
              code="HORIZ"
              label="Endireitar Horizonte"
              value={recipe.crop.rotation}
              min={-45}
              max={45}
              step={0.5}
              unit="°"
              defaultValue={0}
              onStartDrag={commitSnapshot}
              onChange={(rotation) => updateCrop({ rotation })}
            />

            {recipe.crop.aspect !== 'original' && (
              <div className="space-y-3 p-3.5">
                <div className="font-mono-num text-[10px] font-semibold tracking-wider text-[var(--ink-3)] uppercase">
                  POSIÇÃO NO RECORTE (PAN)
                </div>
                <SliderRow
                  label="Deslocar Horizontal"
                  value={recipe.crop.panX}
                  min={-1}
                  max={1}
                  step={0.02}
                  defaultValue={0}
                  onStartDrag={commitSnapshot}
                  onChange={(panX) => updateCrop({ panX })}
                />
                <SliderRow
                  label="Deslocar Vertical"
                  value={recipe.crop.panY}
                  min={-1}
                  max={1}
                  step={0.02}
                  defaultValue={0}
                  onStartDrag={commitSnapshot}
                  onChange={(panY) => updateCrop({ panY })}
                />
              </div>
            )}

            <div className="grid grid-cols-3 divide-x divide-[var(--border-subtle)] bg-[var(--surface-0)]">
              <button
                type="button"
                onClick={() => {
                  commitSnapshot();
                  updateCrop({ quarterTurns: (recipe.crop.quarterTurns + 1) % 4 });
                }}
                className="font-mono-num flex h-10 items-center justify-center gap-1.5 text-[11px] font-semibold text-[var(--ink-1)] hover:bg-[var(--surface-2)]"
              >
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>90°</span>
              </button>
              <button
                type="button"
                aria-pressed={recipe.crop.flipH}
                onClick={() => {
                  commitSnapshot();
                  updateCrop({ flipH: !recipe.crop.flipH });
                }}
                className={`font-mono-num flex h-10 items-center justify-center gap-1.5 text-[11px] font-semibold transition ${
                  recipe.crop.flipH
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
                }`}
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>ESP. H</span>
              </button>
              <button
                type="button"
                aria-pressed={recipe.crop.flipV}
                onClick={() => {
                  commitSnapshot();
                  updateCrop({ flipV: !recipe.crop.flipV });
                }}
                className={`font-mono-num flex h-10 items-center justify-center gap-1.5 text-[11px] font-semibold transition ${
                  recipe.crop.flipV
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
                }`}
              >
                <FlipVertical2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>ESP. V</span>
              </button>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}

function PostSection({
  title,
  subtitle,
  enabled,
  onToggle,
  children,
}: {
  title: string;
  subtitle: string;
  enabled: boolean;
  onToggle: (v: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <div className={`p-3.5 transition ${enabled ? 'bg-[var(--surface-0)]' : 'bg-[var(--surface-1)]'}`}>
      <ToggleRow label={title} description={subtitle} checked={enabled} onChange={onToggle} />
      {enabled && (
        <div className="mt-3 space-y-3 border-t border-[var(--border-subtle)] pt-3">{children}</div>
      )}
    </div>
  );
}
