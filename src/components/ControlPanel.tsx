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
  Sliders,
  Sparkles,
  SunMedium,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { FILM_STOCKS, getFilmStockById } from '../effects/filmStocks';
import {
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
import { ColorRow, SelectRow, SliderRow, ToggleRow } from './SliderControl';

interface ControlPanelProps {
  luts: StoredLutRecord[];
  onImportLutFile: (file: File) => void;
  onDeleteLut: (id: string) => void;
  onToast: (msg: string) => void;
}

const TABS: { id: PanelTab; label: string; icon: typeof Sparkles }[] = [
  { id: 'layers', label: 'Camad.', icon: Layers },
  { id: 'adjust', label: 'Ajuste', icon: Sliders },
  { id: 'color', label: 'Cor', icon: SunMedium },
  { id: 'post', label: 'Acab.', icon: Wand2 },
  { id: 'mask', label: 'Foco', icon: Focus },
  { id: 'crop', label: 'Crop', icon: Crop },
];

const BLEND_OPTIONS: { value: BlendMode; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'screen', label: 'Screen (Luz)' },
  { value: 'multiply', label: 'Multiply (Tinta)' },
  { value: 'overlay', label: 'Overlay (Contraste)' },
  { value: 'soft-light', label: 'Soft Light' },
  { value: 'hard-light', label: 'Hard Light' },
  { value: 'difference', label: 'Difference (Ácido)' },
  { value: 'exclusion', label: 'Exclusion' },
  { value: 'color', label: 'Color (Só Cor)' },
];

const ASPECT_OPTIONS: { id: AspectRatioPreset; label: string }[] = [
  { id: 'original', label: 'Original' },
  { id: '1:1', label: '1:1' },
  { id: '4:5', label: '4:5' },
  { id: '9:16', label: '9:16' },
  { id: '3:2', label: '3:2' },
  { id: '16:9', label: '16:9' },
  { id: '2.39:1', label: '2.39:1' },
];

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return isDesktop;
}

export function ControlPanel({ luts, onImportLutFile, onDeleteLut, onToast }: ControlPanelProps) {
  const {
    recipe,
    studioMode,
    selectedLayerId,
    soloLayerId,
    activeTab,
    mobileSheetOpen,
    setActiveTab,
    setMobileSheetOpen,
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
      selectedLayerId: s.selectedLayerId,
      soloLayerId: s.soloLayerId,
      activeTab: s.activeTab,
      mobileSheetOpen: s.mobileSheetOpen,
      setActiveTab: s.setActiveTab,
      setMobileSheetOpen: s.setMobileSheetOpen,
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

  const isDesktop = useIsDesktop();
  const selectedLayer = getSelectedLayer(recipe.layers, selectedLayerId);
  const lutInputRef = useRef<HTMLInputElement>(null);
  const sheetDragStartY = useRef<number | null>(null);
  const [sheetDragOffset, setSheetDragOffset] = useState(0);
  const [isDraggingSheet, setIsDraggingSheet] = useState(false);

  // Close mobile bottom sheet on Escape key
  useEffect(() => {
    if (isDesktop || !mobileSheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileSheetOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isDesktop, mobileSheetOpen, setMobileSheetOpen]);

  const tabHasActiveEdits: Record<PanelTab, boolean> = {
    layers: recipe.layers.length > 1,
    adjust: recipe.layers.length > 0,
    color: hasNonDefaultPre(recipe.pre),
    post: hasActivePost(recipe.post),
    mask: Boolean(selectedLayer && selectedLayer.mask.mode !== 'none'),
    crop: hasNonDefaultCrop(recipe.crop),
  };

  const panelContent = (
    <div className="flex h-full flex-col">
      {/* Tabs with ARIA tablist semantics & active-edit indicator dots */}
      <div
        role="tablist"
        aria-label="Seções de ajustes"
        className="grid grid-cols-6 gap-1 border-b border-white/10 p-2"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          const hasDot = tabHasActiveEdits[tab.id];
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`relative flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] font-medium transition ${
                isActive
                  ? 'bg-amber-500/18 text-amber-300 ring-1 ring-amber-400/35'
                  : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              {hasDot && (
                <span className="absolute top-1 right-1.5 h-1.5 w-1.5 rounded-full bg-amber-400" />
              )}
            </button>
          );
        })}
      </div>

      {/* Scrollable Tab Content */}
      <div role="tabpanel" className="studio-scroll flex-1 space-y-4 overflow-y-auto p-4">
        {/* ─── TAB 1: LAYERS STACK & LUT LIBRARY ─────────────────────── */}
        {activeTab === 'layers' && (
          <>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-white">Pilha de Camadas</h2>
                <p className="mt-0.5 text-[11px] text-zinc-400">
                  {studioMode === 'layers'
                    ? 'Empilhe filmes, efeitos disruptivos e LUTs em qualquer ordem.'
                    : 'Modo Simples ativo: clicar no dock substitui o filtro sem empilhar.'}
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
                className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                  studioMode === 'layers'
                    ? 'border-sky-400/60 bg-sky-500/15 text-sky-200'
                    : 'border-white/15 bg-white/5 text-zinc-300 hover:bg-white/10'
                }`}
              >
                {studioMode === 'layers' ? 'Camadas ON' : 'Ativar Camadas'}
              </button>
            </div>

            {/* Quick Add Layer Bar */}
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setStudioMode('layers');
                  setAddLayerArmed(true);
                  setActiveCategory('glitch');
                  setMobileSheetOpen(false);
                }}
                className="flex items-center justify-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 py-2 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Efeito</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setStudioMode('layers');
                  setAddLayerArmed(true);
                  setActiveCategory('film');
                  setMobileSheetOpen(false);
                }}
                className="flex items-center justify-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/10 py-2 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/20"
              >
                <Film className="h-3.5 w-3.5" />
                <span>Filme</span>
              </button>
              <button
                type="button"
                onClick={() => lutInputRef.current?.click()}
                className="flex items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/5 py-2 text-[11px] font-semibold text-zinc-200 hover:bg-white/10"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>.cube</span>
              </button>
            </div>

            {recipe.layers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/15 bg-white/[0.02] p-4 text-center text-xs text-zinc-400">
                Nenhuma camada ativa (foto limpa). Escolha um estilo no dock abaixo ou clique em{' '}
                <strong className="text-amber-300">+ Efeito / + Filme</strong>.
              </div>
            ) : (
              <div className="space-y-2">
                {[...recipe.layers].reverse().map((layer, revIdx) => {
                  const actualIdx = recipe.layers.length - 1 - revIdx;
                  const isSel = selectedLayer?.id === layer.id;
                  const isSolo = soloLayerId === layer.id;
                  const kindBadge =
                    layer.kind === 'film' ? '35MM' : layer.kind === 'lut' ? 'LUT' : 'FX';
                  const badgeTone =
                    layer.kind === 'film'
                      ? 'bg-sky-500/20 text-sky-300'
                      : layer.kind === 'lut'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-amber-500/20 text-amber-300';

                  return (
                    <div
                      key={layer.id}
                      className={`rounded-xl border p-2.5 transition ${
                        isSel
                          ? 'border-amber-400/70 bg-amber-500/[0.07]'
                          : 'border-white/10 bg-white/[0.025] hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-pressed={layer.enabled}
                          onClick={() => toggleLayerEnabled(layer.id)}
                          aria-label={layer.enabled ? 'Ocultar camada' : 'Mostrar camada'}
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition ${
                            layer.enabled
                              ? 'text-zinc-200 hover:bg-white/10'
                              : 'text-zinc-600 hover:bg-white/10'
                          }`}
                        >
                          {layer.enabled ? (
                            <Eye className="h-3.5 w-3.5" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" />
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
                            <span className="font-mono-num text-[10px] text-zinc-500">
                              #{actualIdx + 1}
                            </span>
                            <span className={`rounded px-1 py-0.5 text-[9px] font-bold ${badgeTone}`}>
                              {kindBadge}
                            </span>
                            <span
                              className={`truncate text-xs font-semibold ${
                                layer.enabled ? 'text-white' : 'text-zinc-500 line-through'
                              }`}
                            >
                              {getLayerDisplayName(layer)}
                            </span>
                          </div>
                          <div className="font-mono-num mt-0.5 text-[10px] text-zinc-500">
                            {Math.round(layer.opacity * 100)}% · {layer.blendMode}
                            {layer.mask.mode !== 'none' ? ` · mask:${layer.mask.mode}` : ''}
                          </div>
                        </button>

                        <button
                          type="button"
                          aria-pressed={isSolo}
                          onClick={() => toggleSoloLayer(layer.id)}
                          title="Solo (isolar esta camada)"
                          aria-label="Isolar camada"
                          className={`flex h-6 w-6 items-center justify-center rounded text-[10px] font-bold ${
                            isSolo
                              ? 'bg-amber-500 text-zinc-950'
                              : 'text-zinc-500 hover:bg-white/10 hover:text-zinc-200'
                          }`}
                        >
                          S
                        </button>
                      </div>

                      <div className="mt-2 flex items-center justify-between border-t border-white/8 pt-1.5">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={actualIdx === recipe.layers.length - 1}
                            onClick={() => moveLayer(layer.id, 'up')}
                            aria-label="Mover camada para cima"
                            className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-25"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={actualIdx === 0}
                            onClick={() => moveLayer(layer.id, 'down')}
                            aria-label="Mover camada para baixo"
                            className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-25"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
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
                            className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeLayer(layer.id)}
                            aria-label="Remover camada"
                            className="rounded p-1 text-zinc-400 hover:bg-red-500/15 hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Persistent IndexedDB .cube LUT Library */}
            <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.02] p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-200">
                  Biblioteca LUT 3D ({luts.length})
                </span>
                <button
                  type="button"
                  onClick={() => lutInputRef.current?.click()}
                  className="flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[11px] text-zinc-200 hover:bg-white/10"
                >
                  <Upload className="h-3 w-3" />
                  <span>Importar</span>
                </button>
              </div>
              {luts.length === 0 ? (
                <p className="text-[11px] text-zinc-500">
                  LUTs <code className="text-zinc-400">.cube</code> importadas ficam salvas
                  localmente no IndexedDB para uso offline.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {luts.map((lut) => (
                    <div
                      key={lut.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-white/[0.03] px-2.5 py-1.5"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (!addLutLayer(lut.id, lut.name, true)) {
                            onToast(`Limite de ${MAX_LAYERS} camadas atingido.`);
                          }
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate text-xs font-medium text-emerald-300">
                          {lut.name}
                        </div>
                        <div className="font-mono-num text-[10px] text-zinc-500">
                          {lut.size}³ · toque para empilhar
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteLut(lut.id)}
                        aria-label={`Excluir LUT ${lut.name}`}
                        className="rounded p-1 text-zinc-500 hover:bg-red-500/15 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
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
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h2 className="text-sm font-semibold text-white">
                        {getLayerDisplayName(selectedLayer)}
                      </h2>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-zinc-300 uppercase">
                        {selectedLayer.kind === 'film'
                          ? 'Película'
                          : selectedLayer.kind === 'lut'
                            ? 'LUT 3D'
                            : 'Efeito'}
                      </span>
                    </div>
                    {selectedLayer.kind === 'effect' && selectedLayer.effectId && (
                      <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                        {getEffectById(selectedLayer.effectId)?.description}
                      </p>
                    )}
                    {selectedLayer.kind === 'film' && selectedLayer.film && (
                      <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                        {getFilmStockById(selectedLayer.film.stock).description}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => resetLayerParams(selectedLayer.id)}
                    title="Resetar esta camada"
                    aria-label="Resetar esta camada"
                    className="rounded-lg border border-white/10 p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="space-y-3 rounded-xl border border-white/8 bg-white/[0.025] p-3">
                  <SliderRow
                    label="Opacidade (Mix)"
                    value={selectedLayer.opacity}
                    min={0}
                    max={1}
                    step={0.01}
                    defaultValue={1}
                    onStartDrag={commitSnapshot}
                    onChange={(opacity) => updateLayer(selectedLayer.id, { opacity })}
                  />
                  <SelectRow
                    label="Modo de Mesclagem"
                    value={selectedLayer.blendMode}
                    options={BLEND_OPTIONS}
                    onChange={(v) =>
                      updateLayer(selectedLayer.id, { blendMode: v as BlendMode }, true)
                    }
                  />
                </div>

                {selectedLayer.kind === 'effect' && selectedLayer.effectId && (() => {
                  const fxDef = getEffectById(selectedLayer.effectId);
                  if (!fxDef) return null;
                  const params = selectedLayer.effectParams ?? {};
                  return (
                    <div className="space-y-3.5">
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

                {selectedLayer.kind === 'film' && selectedLayer.film && (() => {
                  const film = selectedLayer.film;
                  const stockDef = getFilmStockById(film.stock);
                  return (
                    <>
                      <div className="grid grid-cols-2 gap-1.5">
                        {FILM_STOCKS.filter((s) => s.id !== 'none').map((stock) => {
                          const isSel = film.stock === stock.id;
                          return (
                            <button
                              key={stock.id}
                              type="button"
                              aria-pressed={isSel}
                              onClick={() => changeFilmLayerStock(selectedLayer.id, stock.id)}
                              className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition ${
                                isSel
                                  ? 'border-sky-400/70 bg-sky-500/12 text-white'
                                  : 'border-white/8 bg-white/[0.02] text-zinc-300 hover:bg-white/[0.06]'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="truncate text-[11px] font-semibold">
                                  {stock.shortName}
                                </div>
                                <div className="truncate text-[9.5px] text-zinc-500">
                                  {stock.era}
                                </div>
                              </div>
                              <div className="flex shrink-0 -space-x-1">
                                {stock.swatch.map((c, i) => (
                                  <span
                                    key={i}
                                    className="h-2.5 w-2.5 rounded-full ring-1 ring-black/60"
                                    style={{ background: c }}
                                  />
                                ))}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      <div className="space-y-3 rounded-xl border border-white/8 bg-white/[0.025] p-3">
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
                        <div className="space-y-3 rounded-xl border border-sky-500/20 bg-sky-500/5 p-3">
                          <div className="text-[11px] font-semibold text-sky-300">Split-Tone Lab</div>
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

                      {film.stock === 'digicam-ccd' && (
                        <div className="space-y-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
                          <div className="text-[11px] font-semibold text-amber-300">Sensor CCD 2000s</div>
                          <SliderRow
                            label="Micro-Nitidez Digital"
                            value={film.ccdSharpness}
                            min={0}
                            max={1}
                            step={0.02}
                            defaultValue={0.45}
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
                            defaultValue={0.35}
                            onStartDrag={commitSnapshot}
                            onChange={(ccdBloom) => updateLayerFilm(selectedLayer.id, { ccdBloom })}
                          />
                        </div>
                      )}
                    </>
                  );
                })()}

                <button
                  type="button"
                  onClick={() => {
                    setStudioMode('layers');
                    setAddLayerArmed(true);
                    setActiveTab('layers');
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-sky-400/35 bg-sky-500/[0.06] py-2.5 text-xs font-medium text-sky-200 transition hover:bg-sky-500/15"
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>Empilhar outra camada por cima</span>
                </button>
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-white/15 bg-white/[0.02] p-5 text-center">
                <Sparkles className="mx-auto h-6 w-6 text-zinc-500" />
                <p className="mt-2 text-xs font-medium text-zinc-200">Foto Limpa (RAW)</p>
                <p className="mt-1 text-[11px] text-zinc-400">
                  Escolha um efeito ou película na barra inferior — ou ative o{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setStudioMode('layers');
                      setActiveTab('layers');
                    }}
                    className="font-semibold text-sky-300 hover:underline"
                  >
                    Modo Camadas
                  </button>{' '}
                  para combinar vários.
                </p>
              </div>
            )}
          </>
        )}

        {/* ─── TAB 3: DARKROOM COLOR ─────────────────────────────────── */}
        {activeTab === 'color' && (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Darkroom Base</h2>
              <button
                type="button"
                onClick={resetPre}
                aria-label="Resetar ajustes de cor"
                className="flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            </div>
            <div className="space-y-3.5">
              <SliderRow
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
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Acabamento Global</h2>
              <button
                type="button"
                onClick={resetPost}
                aria-label="Resetar acabamento global"
                className="flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            </div>

            <PostCard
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
            </PostCard>

            <PostCard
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
            </PostCard>

            <PostCard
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
            </PostCard>

            <PostCard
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
            </PostCard>

            <PostCard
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
            </PostCard>

            <PostCard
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
            </PostCard>
          </>
        )}

        {/* ─── TAB 5: PER-LAYER SPATIAL + LUMINANCE MASK ─────────────── */}
        {activeTab === 'mask' && (
          <>
            {selectedLayer ? (
              <>
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      Máscara · {getLayerDisplayName(selectedLayer)}
                    </h2>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      Restrinja esta camada por área (arraste a alça na foto!) ou por faixa de luz.
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Resetar máscara"
                    title="Resetar máscara"
                    onClick={() => resetLayerMask(selectedLayer.id)}
                    className="rounded-lg border border-white/10 p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'none', label: 'Off' },
                      { id: 'radial', label: 'Radial' },
                      { id: 'linear', label: 'Linear' },
                      { id: 'luma', label: 'Luz' },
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
                      className={`rounded-lg border py-2 text-xs font-medium transition ${
                        selectedLayer.mask.mode === m.id
                          ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                          : 'border-white/10 bg-white/[0.02] text-zinc-400 hover:bg-white/5'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {selectedLayer.mask.mode !== 'none' && (
                  <div className="space-y-3.5 rounded-xl border border-white/8 bg-white/[0.025] p-3">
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
                          label="Centro X (ou arraste na foto)"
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
              <p className="rounded-xl border border-dashed border-white/15 p-4 text-center text-xs text-zinc-400">
                Selecione ou adicione uma camada para aplicar máscara.
              </p>
            )}
          </>
        )}

        {/* ─── TAB 6: CROP, ROTATE & PAN ─────────────────────────────── */}
        {activeTab === 'crop' && (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Enquadramento</h2>
              <button
                type="button"
                onClick={resetCrop}
                aria-label="Resetar enquadramento"
                className="flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-medium text-zinc-300">Proporção (Aspect Ratio)</span>
              <div className="grid grid-cols-4 gap-1.5">
                {ASPECT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={recipe.crop.aspect === opt.id}
                    onClick={() => {
                      commitSnapshot();
                      updateCrop({ aspect: opt.id });
                    }}
                    className={`rounded-lg border py-1.5 text-[11px] font-medium transition ${
                      recipe.crop.aspect === opt.id
                        ? 'border-amber-400 bg-amber-500/18 text-amber-200'
                        : 'border-white/10 bg-white/[0.02] text-zinc-400 hover:bg-white/5'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <SliderRow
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
              <div className="space-y-3 rounded-xl border border-white/8 bg-white/[0.025] p-3">
                <div className="text-[11px] font-medium text-zinc-300">
                  Posição dentro do recorte (Pan)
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

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  commitSnapshot();
                  updateCrop({ quarterTurns: (recipe.crop.quarterTurns + 1) % 4 });
                }}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 py-2 text-xs text-zinc-200 hover:bg-white/10"
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>90°</span>
              </button>
              <button
                type="button"
                aria-pressed={recipe.crop.flipH}
                onClick={() => {
                  commitSnapshot();
                  updateCrop({ flipH: !recipe.crop.flipH });
                }}
                className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs ${
                  recipe.crop.flipH
                    ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                    : 'border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10'
                }`}
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" />
                <span>Esp. H</span>
              </button>
              <button
                type="button"
                aria-pressed={recipe.crop.flipV}
                onClick={() => {
                  commitSnapshot();
                  updateCrop({ flipV: !recipe.crop.flipV });
                }}
                className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs ${
                  recipe.crop.flipV
                    ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                    : 'border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10'
                }`}
              >
                <FlipVertical2 className="h-3.5 w-3.5" />
                <span>Esp. V</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );

  // Single-mount architecture: ONE hidden file input + EITHER desktop sidebar OR mobile sheet!
  return (
    <>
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

      {isDesktop ? (
        <aside className="flex w-80 shrink-0 flex-col border-l border-white/10 bg-[#111116] xl:w-[340px]">
          {panelContent}
        </aside>
      ) : mobileSheetOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Estúdio de Ajustes"
          className="fixed inset-0 z-40 flex flex-col justify-end"
        >
          <button
            type="button"
            aria-label="Fechar painel de ajustes"
            onClick={() => setMobileSheetOpen(false)}
            className="flex-1 cursor-default bg-transparent"
          />
          <div
            style={{ transform: `translateY(${sheetDragOffset}px)` }}
            className={`pb-safe flex h-[56dvh] flex-col rounded-t-2xl border-t border-white/15 bg-[#111116]/96 shadow-[0_-18px_50px_rgba(0,0,0,0.7)] backdrop-blur-xl ${
              isDraggingSheet ? '' : 'transition-transform'
            }`}
          >
            <div
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest('button')) return;
                sheetDragStartY.current = e.clientY;
                setIsDraggingSheet(true);
                (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (sheetDragStartY.current === null) return;
                setSheetDragOffset(Math.max(0, e.clientY - sheetDragStartY.current));
              }}
              onPointerUp={() => {
                if (sheetDragOffset > 70) setMobileSheetOpen(false);
                sheetDragStartY.current = null;
                setIsDraggingSheet(false);
                setSheetDragOffset(0);
              }}
              onPointerCancel={() => {
                sheetDragStartY.current = null;
                setIsDraggingSheet(false);
                setSheetDragOffset(0);
              }}
              className="flex cursor-grab touch-none items-center justify-between border-b border-white/10 px-4 py-2.5"
            >
              <div className="flex items-center gap-2">
                <div className="h-1 w-9 rounded-full bg-white/25" />
                <span className="text-xs font-semibold text-zinc-200">Estúdio de Ajustes</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                aria-label="Fechar ajustes"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-zinc-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-hidden">{panelContent}</div>
          </div>
        </div>
      ) : null}
    </>
  );
}

function PostCard({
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
    <div
      className={`rounded-xl border p-3 transition ${
        enabled ? 'border-amber-500/35 bg-amber-500/[0.04]' : 'border-white/8 bg-white/[0.02]'
      }`}
    >
      <ToggleRow label={title} description={subtitle} checked={enabled} onChange={onToggle} />
      {enabled && <div className="mt-3 space-y-3 border-t border-white/8 pt-3">{children}</div>}
    </div>
  );
}
