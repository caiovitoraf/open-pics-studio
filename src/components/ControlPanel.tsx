import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Plus,
  RotateCcw,
  RotateCw,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { memo, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { switchToSingleModeSafely } from '../store/modeGuards';
import {
  BLEND_MODE_LABELS,
  CROP_ASPECT_OPTIONS,
  CROP_BOUNDS,
  FILM_BOUNDS,
  MASK_BOUNDS,
  MASK_MODE_LABELS,
  POST_BOUNDS,
  PRE_SLIDER_SPECS,
} from '../effects/controlSchemas';
import { getFilmStockById } from '../effects/filmStocks';
import {
  createFilmLayerParams,
  DEFAULT_MASK,
  DEFAULT_POST,
  DEFAULT_PRE,
  getEffectById,
  getLayerDisplayName,
} from '../effects/registry';
import type { StoredLutRecord } from '../engine/lutStorage';
import type { ThumbnailMap } from '../engine/ThumbnailGenerator';
import {
  getSelectedLayer,
  hasActivePost,
  hasNonDefaultCrop,
  hasNonDefaultPre,
  MAX_LAYERS,
  useEditorStore,
  type PanelTab,
} from '../store/useEditorStore';
import type { BlendMode, FilmStockId, MaskSettings } from '../types/editor';
import { ColorRow, SelectRow, SliderRow, ToggleRow } from './SliderControl';
import { FilmCatalogModal } from './ui/FilmCatalogModal';

interface ControlPanelProps {
  luts: StoredLutRecord[];
  thumbnails?: ThumbnailMap;
  onImportLutFile: (file: File) => void;
  onDeleteLut: (id: string) => void;
  onToast: (msg: string) => void;
}

const BLEND_OPTIONS: { value: BlendMode; label: string }[] = (
  Object.keys(BLEND_MODE_LABELS) as BlendMode[]
).map((value) => ({ value, label: BLEND_MODE_LABELS[value] }));

const PRE_GROUPS: { id: 'light' | 'color' | 'optics'; title: string }[] = [
  { id: 'light', title: '01 · Luz & Tom' },
  { id: 'color', title: '02 · Cor & Balanço' },
  { id: 'optics', title: '03 · Óptica' },
];

export const ControlPanel = memo(function ControlPanel({
  luts,
  thumbnails = {},
  onImportLutFile,
  onDeleteLut,
  onToast,
}: ControlPanelProps) {
  const {
    recipe,
    studioMode,
    selectedLayerId,
    soloLayerId,
    activeTab,
    favoriteFilms,
    setStudioMode,
    setAddLayerArmed,
    setActiveTab,
    toggleFavoriteFilm,
    selectLayer,
    toggleLayerEnabled,
    toggleSoloLayer,
    updateLayer,
    moveLayer,
    duplicateLayer,
    removeLayer,
    updateLayerParam,
    updateLayerFilm,
    changeFilmLayerStock,
    resetLayerParams,
    updateLayerMask,
    resetLayerMask,
    addLutLayer,
    updatePre,
    updatePost,
    updateCrop,
    resetPre,
    resetPost,
    resetCrop,
    commitSnapshot,
  } = useEditorStore(
    useShallow((s) => ({
      recipe: s.recipe,
      studioMode: s.studioMode,
      selectedLayerId: s.selectedLayerId,
      soloLayerId: s.soloLayerId,
      activeTab: s.activeTab,
      favoriteFilms: s.favoriteFilms,
      setStudioMode: s.setStudioMode,
      setAddLayerArmed: s.setAddLayerArmed,
      setActiveTab: s.setActiveTab,
      toggleFavoriteFilm: s.toggleFavoriteFilm,
      selectLayer: s.selectLayer,
      toggleLayerEnabled: s.toggleLayerEnabled,
      toggleSoloLayer: s.toggleSoloLayer,
      updateLayer: s.updateLayer,
      moveLayer: s.moveLayer,
      duplicateLayer: s.duplicateLayer,
      removeLayer: s.removeLayer,
      updateLayerParam: s.updateLayerParam,
      updateLayerFilm: s.updateLayerFilm,
      changeFilmLayerStock: s.changeFilmLayerStock,
      resetLayerParams: s.resetLayerParams,
      updateLayerMask: s.updateLayerMask,
      resetLayerMask: s.resetLayerMask,
      addLutLayer: s.addLutLayer,
      updatePre: s.updatePre,
      updatePost: s.updatePost,
      updateCrop: s.updateCrop,
      resetPre: s.resetPre,
      resetPost: s.resetPost,
      resetCrop: s.resetCrop,
      commitSnapshot: s.commitSnapshot,
    }))
  );

  const [catalogOpen, setCatalogOpen] = useState(false);
  const lutInputRef = useRef<HTMLInputElement>(null);

  const selectedLayer = getSelectedLayer(recipe.layers, selectedLayerId);
  const activeEffectDef =
    selectedLayer?.kind === 'effect' && selectedLayer.effectId
      ? getEffectById(selectedLayer.effectId)
      : undefined;
  const activeFilmStock =
    selectedLayer?.kind === 'film' && selectedLayer.film && selectedLayer.film.stock !== 'none'
      ? getFilmStockById(selectedLayer.film.stock)
      : null;

  const favoriteSet = useMemo(() => new Set<FilmStockId>(favoriteFilms), [favoriteFilms]);
  const atMaxLayers = recipe.layers.length >= MAX_LAYERS;

  const tabs: { id: PanelTab; label: string; dirty?: boolean }[] = [
    { id: 'adjust', label: 'Ajuste', dirty: Boolean(selectedLayer) },
    { id: 'color', label: 'Cor', dirty: hasNonDefaultPre(recipe.pre) },
    { id: 'post', label: 'Acab.', dirty: hasActivePost(recipe.post) },
    {
      id: 'mask',
      label: 'Másc.',
      dirty: Boolean(selectedLayer && selectedLayer.mask.mode !== 'none'),
    },
    { id: 'layers', label: 'Pilha', dirty: recipe.layers.length > 1 },
    { id: 'crop', label: 'Corte', dirty: hasNonDefaultCrop(recipe.crop) },
  ];

  return (
    <>
      <aside
        aria-label="Painel de controles do estúdio"
        className="flex h-full w-[336px] shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--surface-1)]/92 backdrop-blur-md xl:w-[356px]"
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

        {/* Kino Flux Pill Tab Bar */}
        <nav
          aria-label="Seções de ajuste"
          className="grid shrink-0 grid-cols-3 gap-1 border-b border-[var(--border-subtle)] p-2.5"
        >
          {tabs.map((tab) => {
            const sel = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={sel ? 'page' : undefined}
                onClick={() => setActiveTab(tab.id)}
                className={`flex h-9 items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition ${
                  sel
                    ? 'bg-white/[0.15] text-[var(--ink-1)]'
                    : 'text-[var(--ink-3)] hover:bg-[var(--pill-bg)] hover:text-[var(--ink-1)]'
                }`}
              >
                <span>{tab.label}</span>
                {tab.dirty && (
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Scrollable Inspector Body */}
        <div className="studio-scroll min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
          {activeTab === 'adjust' && (
            <>
              {!selectedLayer ? (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)] p-5 text-center">
                  <p className="text-sm font-semibold text-[var(--ink-1)]">Nenhuma camada ativa</p>
                  <p className="mt-1 text-xs text-[var(--ink-3)]">
                    Escolha uma película 35mm ou efeito no dock abaixo para começar.
                  </p>
                  <button
                    type="button"
                    onClick={() => setCatalogOpen(true)}
                    className="mt-3 h-9 rounded-full bg-[var(--accent)] px-4 text-xs font-bold text-[var(--accent-ink)]"
                  >
                    Abrir Catálogo 35mm (68)
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Hidden Layer Alert */}
                  {!selectedLayer.enabled && (
                    <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-400/40 bg-amber-500/12 px-3 py-2">
                      <span className="text-xs font-semibold text-amber-200">
                        Esta camada está oculta
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleLayerEnabled(selectedLayer.id)}
                        className="rounded-full bg-amber-400 px-3 py-1 text-xs font-bold text-black"
                      >
                        Mostrar
                      </button>
                    </div>
                  )}

                  {/* Compact Active Emulsion / Effect Identity Card (NO duplicated 280px film grid!) */}
                  <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {activeFilmStock && (
                          <span
                            className="h-10 w-10 shrink-0 rounded-xl"
                            style={{
                              background: `linear-gradient(135deg, ${activeFilmStock.swatch[0]}, ${activeFilmStock.swatch[1]} 65%, ${activeFilmStock.swatch[2]})`,
                            }}
                          />
                        )}
                        <div className="min-w-0">
                          <h2 className="truncate text-sm font-bold text-[var(--ink-1)]">
                            {getLayerDisplayName(selectedLayer)}
                          </h2>
                          <div className="font-mono-num truncate text-[11px] text-[var(--ink-3)]">
                            {activeFilmStock
                              ? activeFilmStock.era
                              : activeEffectDef
                                ? activeEffectDef.badge === 'CPU'
                                  ? 'Processamento CPU'
                                  : 'Efeito GPU WebGL2'
                                : 'LUT 3D (.cube)'}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {activeFilmStock && (
                          <>
                            <button
                              type="button"
                              aria-pressed={favoriteSet.has(activeFilmStock.id)}
                              onClick={() => toggleFavoriteFilm(activeFilmStock.id)}
                              aria-label="Favoritar película"
                              className="kino-pill flex h-8 w-8 items-center justify-center text-[var(--accent)]"
                            >
                              <Star
                                className="h-3.5 w-3.5"
                                strokeWidth={1.5}
                                fill={favoriteSet.has(activeFilmStock.id) ? 'var(--accent)' : 'none'}
                                aria-hidden="true"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => setCatalogOpen(true)}
                              className="kino-pill flex h-8 items-center gap-1 px-2.5 text-xs font-semibold text-[var(--ink-1)]"
                            >
                              <span>Trocar</span>
                              <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            resetLayerParams(selectedLayer.id);
                            onToast('Parâmetros da camada restaurados.');
                          }}
                          title="Resetar camada"
                          aria-label="Resetar camada"
                          className="kino-pill flex h-8 w-8 items-center justify-center text-[var(--ink-2)] hover:text-[var(--ink-1)]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {(activeFilmStock?.description || activeEffectDef?.description) && (
                      <p className="text-xs leading-relaxed text-[var(--ink-2)]">
                        {activeFilmStock?.description ?? activeEffectDef?.description}
                      </p>
                    )}
                  </div>

                  {/* Opacity + Blend Mode */}
                  <div className="space-y-3">
                    <SliderRow
                      label="Opacidade da Camada"
                      value={Math.round(selectedLayer.opacity * 100)}
                      min={0}
                      max={100}
                      step={1}
                      unit="%"
                      defaultValue={100}
                      onStartDrag={commitSnapshot}
                      onChange={(v) => updateLayer(selectedLayer.id, { opacity: v / 100 })}
                    />
                    <SelectRow
                      label="Modo de Mesclagem"
                      value={selectedLayer.blendMode}
                      options={BLEND_OPTIONS}
                      onChange={(v) => updateLayer(selectedLayer.id, { blendMode: v as BlendMode }, true)}
                    />
                  </div>

                  {/* Film Layer Sliders (all above the fold!) */}
                  {selectedLayer.kind === 'film' && selectedLayer.film && (
                    <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
                      {(() => {
                        const f = selectedLayer.film!;
                        const defs = createFilmLayerParams(f.stock);
                        return (
                          <>
                            <SliderRow
                              label="Calor / Balanço"
                              value={f.warmth}
                              {...FILM_BOUNDS.warmth}
                              bipolar
                              defaultValue={defs.warmth}
                              onStartDrag={commitSnapshot}
                              onChange={(v) => updateLayerFilm(selectedLayer.id, { warmth: v })}
                            />
                            <SliderRow
                              label="Saturação de Emulsão"
                              value={f.saturation}
                              {...FILM_BOUNDS.saturation}
                              bipolar
                              defaultValue={defs.saturation}
                              onStartDrag={commitSnapshot}
                              onChange={(v) => updateLayerFilm(selectedLayer.id, { saturation: v })}
                            />
                            <SliderRow
                              label="Curva S (Contraste)"
                              value={f.contrast}
                              {...FILM_BOUNDS.contrast}
                              bipolar
                              defaultValue={defs.contrast}
                              onStartDrag={commitSnapshot}
                              onChange={(v) => updateLayerFilm(selectedLayer.id, { contrast: v })}
                            />
                            <SliderRow
                              label="Fade de Pretos"
                              value={f.fade}
                              {...FILM_BOUNDS.fade}
                              defaultValue={defs.fade}
                              onStartDrag={commitSnapshot}
                              onChange={(v) => updateLayerFilm(selectedLayer.id, { fade: v })}
                            />
                            <SliderRow
                              label="Highlight Roll-off"
                              value={f.highlightRolloff}
                              {...FILM_BOUNDS.highlightRolloff}
                              defaultValue={defs.highlightRolloff}
                              onStartDrag={commitSnapshot}
                              onChange={(v) =>
                                updateLayerFilm(selectedLayer.id, { highlightRolloff: v })
                              }
                            />
                            <SliderRow
                              label="Halation da Película"
                              value={f.halation}
                              {...FILM_BOUNDS.halation}
                              defaultValue={defs.halation}
                              onStartDrag={commitSnapshot}
                              onChange={(v) => updateLayerFilm(selectedLayer.id, { halation: v })}
                            />
                            {activeFilmStock?.isDigicam && (
                              <>
                                <SliderRow
                                  label="Nitidez CCD"
                                  value={f.ccdSharpness}
                                  {...FILM_BOUNDS.ccdSharpness}
                                  defaultValue={defs.ccdSharpness}
                                  onStartDrag={commitSnapshot}
                                  onChange={(v) =>
                                    updateLayerFilm(selectedLayer.id, { ccdSharpness: v })
                                  }
                                />
                                <SliderRow
                                  label="Bloom CCD"
                                  value={f.ccdBloom}
                                  {...FILM_BOUNDS.ccdBloom}
                                  defaultValue={defs.ccdBloom}
                                  onStartDrag={commitSnapshot}
                                  onChange={(v) => updateLayerFilm(selectedLayer.id, { ccdBloom: v })}
                                />
                              </>
                            )}
                            {f.stock === 'split-tone' && (
                              <>
                                <SliderRow
                                  label="Matiz Sombras"
                                  value={f.shadowHue}
                                  {...FILM_BOUNDS.shadowHue}
                                  unit="°"
                                  defaultValue={defs.shadowHue}
                                  onStartDrag={commitSnapshot}
                                  onChange={(v) =>
                                    updateLayerFilm(selectedLayer.id, { shadowHue: v })
                                  }
                                />
                                <SliderRow
                                  label="Força Sombras"
                                  value={f.shadowStrength}
                                  {...FILM_BOUNDS.shadowStrength}
                                  defaultValue={defs.shadowStrength}
                                  onStartDrag={commitSnapshot}
                                  onChange={(v) =>
                                    updateLayerFilm(selectedLayer.id, { shadowStrength: v })
                                  }
                                />
                                <SliderRow
                                  label="Matiz Altas Luzes"
                                  value={f.highlightHue}
                                  {...FILM_BOUNDS.highlightHue}
                                  unit="°"
                                  defaultValue={defs.highlightHue}
                                  onStartDrag={commitSnapshot}
                                  onChange={(v) =>
                                    updateLayerFilm(selectedLayer.id, { highlightHue: v })
                                  }
                                />
                                <SliderRow
                                  label="Força Altas Luzes"
                                  value={f.highlightStrength}
                                  {...FILM_BOUNDS.highlightStrength}
                                  defaultValue={defs.highlightStrength}
                                  onStartDrag={commitSnapshot}
                                  onChange={(v) =>
                                    updateLayerFilm(selectedLayer.id, { highlightStrength: v })
                                  }
                                />
                              </>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  )}

                  {/* Effect Layer Parameters */}
                  {selectedLayer.kind === 'effect' && activeEffectDef && (
                    <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
                      {activeEffectDef.params.map((p) => {
                        const params = selectedLayer.effectParams ?? {};
                        if (p.visibleWhen && !p.visibleWhen(params)) return null;
                        const val = params[p.key] ?? p.defaultValue;

                        if (p.type === 'slider') {
                          return (
                            <SliderRow
                              key={p.key}
                              label={p.label}
                              value={typeof val === 'number' ? val : Number(p.defaultValue)}
                              min={p.min ?? 0}
                              max={p.max ?? 1}
                              step={p.step ?? 0.01}
                              unit={p.unit ?? ''}
                              defaultValue={Number(p.defaultValue)}
                              onStartDrag={commitSnapshot}
                              onChange={(v) => updateLayerParam(selectedLayer.id, p.key, v)}
                            />
                          );
                        }
                        if (p.type === 'toggle') {
                          return (
                            <ToggleRow
                              key={p.key}
                              label={p.label}
                              checked={Boolean(val)}
                              onChange={(v) => {
                                commitSnapshot();
                                updateLayerParam(selectedLayer.id, p.key, v);
                              }}
                            />
                          );
                        }
                        if (p.type === 'select' && p.options) {
                          return (
                            <SelectRow
                              key={p.key}
                              label={p.label}
                              value={val as string | number}
                              options={p.options}
                              onChange={(v) => {
                                commitSnapshot();
                                const isNum = typeof p.defaultValue === 'number';
                                updateLayerParam(
                                  selectedLayer.id,
                                  p.key,
                                  isNum ? Number(v) : v
                                );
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
                  )}

                  {/* Quick Stack Action (correctly respects disabled={atMaxLayers}!) */}
                  <div className="border-t border-[var(--border-subtle)] pt-3">
                    <button
                      type="button"
                      disabled={atMaxLayers}
                      onClick={() => {
                        setStudioMode('layers');
                        setAddLayerArmed(true);
                        onToast('Modo Pilha armado: escolha outro filme ou efeito no dock.');
                      }}
                      className="kino-pill flex h-10 w-full items-center justify-center gap-1.5 text-xs font-semibold text-[var(--ink-1)] disabled:opacity-35"
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Empilhar outra camada ({recipe.layers.length}/{MAX_LAYERS})</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* COR — Grouped into 3 clear blocks (<= 5 sliders each) */}
          {activeTab === 'color' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[var(--ink-1)]">Laboratório Base</h2>
                <button
                  type="button"
                  onClick={() => {
                    resetPre();
                    onToast('Ajustes de cor restaurados.');
                  }}
                  className="kino-pill flex h-8 items-center gap-1.5 px-3 text-xs font-semibold text-[var(--ink-2)] hover:text-[var(--ink-1)]"
                >
                  <RotateCcw className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                  <span>Resetar</span>
                </button>
              </div>

              {PRE_GROUPS.map((grp) => (
                <section key={grp.id} className="space-y-3 border-t border-[var(--border-subtle)] pt-3.5">
                  <h3 className="font-mono-num text-[11px] font-bold tracking-wider text-[var(--ink-3)] uppercase">
                    {grp.title}
                  </h3>
                  {PRE_SLIDER_SPECS.filter((s) => s.group === grp.id).map((spec) => (
                    <SliderRow
                      key={spec.key}
                      label={spec.label}
                      value={recipe.pre[spec.key]}
                      min={spec.min}
                      max={spec.max}
                      step={spec.step}
                      unit={spec.unit ?? ''}
                      bipolar={spec.bipolar}
                      defaultValue={DEFAULT_PRE[spec.key]}
                      onStartDrag={commitSnapshot}
                      onChange={(v) => updatePre({ [spec.key]: v })}
                    />
                  ))}
                  {grp.id === 'optics' && (
                    <ToggleRow
                      label="Inverter Negativo"
                      checked={recipe.pre.invert}
                      onChange={(v) => {
                        commitSnapshot();
                        updatePre({ invert: v });
                      }}
                    />
                  )}
                </section>
              ))}
            </div>
          )}

          {/* ACABAMENTO (POST) */}
          {activeTab === 'post' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[var(--ink-1)]">Acabamento Óptico</h2>
                <button
                  type="button"
                  onClick={() => {
                    resetPost();
                    onToast('Acabamento restaurado.');
                  }}
                  className="kino-pill flex h-8 items-center gap-1.5 px-3 text-xs font-semibold text-[var(--ink-2)] hover:text-[var(--ink-1)]"
                >
                  <RotateCcw className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                  <span>Resetar</span>
                </button>
              </div>

              {/* Grão 35mm */}
              <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)] p-3.5">
                <ToggleRow
                  label="Grão 35mm"
                  checked={recipe.post.grainEnabled}
                  onChange={(v) => {
                    commitSnapshot();
                    updatePost({ grainEnabled: v });
                  }}
                />
                {recipe.post.grainEnabled && (
                  <>
                    <SliderRow
                      label="Intensidade"
                      value={recipe.post.grainIntensity}
                      {...POST_BOUNDS.grainIntensity}
                      defaultValue={DEFAULT_POST.grainIntensity}
                      onStartDrag={commitSnapshot}
                      onChange={(v) => updatePost({ grainIntensity: v })}
                    />
                    <SliderRow
                      label="Tamanho"
                      value={recipe.post.grainSize}
                      {...POST_BOUNDS.grainSize}
                      defaultValue={DEFAULT_POST.grainSize}
                      onStartDrag={commitSnapshot}
                      onChange={(v) => updatePost({ grainSize: v })}
                    />
                    <ToggleRow
                      label="Grão Cromático"
                      checked={recipe.post.grainColor}
                      onChange={(v) => {
                        commitSnapshot();
                        updatePost({ grainColor: v });
                      }}
                    />
                  </>
                )}
              </div>

              {/* Halation */}
              <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)] p-3.5">
                <ToggleRow
                  label="Halation Global"
                  checked={recipe.post.halationEnabled}
                  onChange={(v) => {
                    commitSnapshot();
                    updatePost({ halationEnabled: v });
                  }}
                />
                {recipe.post.halationEnabled && (
                  <>
                    <SliderRow
                      label="Intensidade"
                      value={recipe.post.halationIntensity}
                      {...POST_BOUNDS.halationIntensity}
                      defaultValue={DEFAULT_POST.halationIntensity}
                      onStartDrag={commitSnapshot}
                      onChange={(v) => updatePost({ halationIntensity: v })}
                    />
                    <SliderRow
                      label="Limiar"
                      value={recipe.post.halationThreshold}
                      {...POST_BOUNDS.halationThreshold}
                      defaultValue={DEFAULT_POST.halationThreshold}
                      onStartDrag={commitSnapshot}
                      onChange={(v) => updatePost({ halationThreshold: v })}
                    />
                    <SliderRow
                      label="Raio"
                      value={recipe.post.halationRadius}
                      {...POST_BOUNDS.halationRadius}
                      unit="px"
                      defaultValue={DEFAULT_POST.halationRadius}
                      onStartDrag={commitSnapshot}
                      onChange={(v) => updatePost({ halationRadius: v })}
                    />
                  </>
                )}
              </div>

              {/* Bloom */}
              <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)] p-3.5">
                <ToggleRow
                  label="Pro-Mist / Bloom"
                  checked={recipe.post.bloomEnabled}
                  onChange={(v) => {
                    commitSnapshot();
                    updatePost({ bloomEnabled: v });
                  }}
                />
                {recipe.post.bloomEnabled && (
                  <>
                    <SliderRow
                      label="Intensidade"
                      value={recipe.post.bloomIntensity}
                      {...POST_BOUNDS.bloomIntensity}
                      defaultValue={DEFAULT_POST.bloomIntensity}
                      onStartDrag={commitSnapshot}
                      onChange={(v) => updatePost({ bloomIntensity: v })}
                    />
                    <SliderRow
                      label="Limiar"
                      value={recipe.post.bloomThreshold}
                      {...POST_BOUNDS.bloomThreshold}
                      defaultValue={DEFAULT_POST.bloomThreshold}
                      onStartDrag={commitSnapshot}
                      onChange={(v) => updatePost({ bloomThreshold: v })}
                    />
                    <SliderRow
                      label="Raio"
                      value={recipe.post.bloomRadius}
                      {...POST_BOUNDS.bloomRadius}
                      unit="px"
                      defaultValue={DEFAULT_POST.bloomRadius}
                      onStartDrag={commitSnapshot}
                      onChange={(v) => updatePost({ bloomRadius: v })}
                    />
                  </>
                )}
              </div>

              {/* Chromatic */}
              <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)] p-3.5">
                <ToggleRow
                  label="Aberração Cromática"
                  checked={recipe.post.chromaticEnabled}
                  onChange={(v) => {
                    commitSnapshot();
                    updatePost({ chromaticEnabled: v });
                  }}
                />
                {recipe.post.chromaticEnabled && (
                  <>
                    <SliderRow
                      label="Deslocamento RGB"
                      value={recipe.post.chromaticOffset}
                      {...POST_BOUNDS.chromaticOffset}
                      unit="px"
                      defaultValue={DEFAULT_POST.chromaticOffset}
                      onStartDrag={commitSnapshot}
                      onChange={(v) => updatePost({ chromaticOffset: v })}
                    />
                    <ToggleRow
                      label="Lente Radial"
                      checked={recipe.post.chromaticRadial}
                      onChange={(v) => {
                        commitSnapshot();
                        updatePost({ chromaticRadial: v });
                      }}
                    />
                  </>
                )}
              </div>

              {/* Vignette */}
              <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)] p-3.5">
                <ToggleRow
                  label="Vinheta Óptica"
                  checked={recipe.post.vignetteEnabled}
                  onChange={(v) => {
                    commitSnapshot();
                    updatePost({ vignetteEnabled: v });
                  }}
                />
                {recipe.post.vignetteEnabled && (
                  <>
                    <SliderRow
                      label="Intensidade"
                      value={recipe.post.vignetteIntensity}
                      {...POST_BOUNDS.vignetteIntensity}
                      defaultValue={DEFAULT_POST.vignetteIntensity}
                      onStartDrag={commitSnapshot}
                      onChange={(v) => updatePost({ vignetteIntensity: v })}
                    />
                    <SliderRow
                      label="Abertura"
                      value={recipe.post.vignetteRadius}
                      {...POST_BOUNDS.vignetteRadius}
                      defaultValue={DEFAULT_POST.vignetteRadius}
                      onStartDrag={commitSnapshot}
                      onChange={(v) => updatePost({ vignetteRadius: v })}
                    />
                  </>
                )}
              </div>

              {/* Scanlines & CRT */}
              <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)] p-3.5">
                <ToggleRow
                  label="Scanlines & Tubo CRT"
                  checked={recipe.post.scanlinesEnabled}
                  onChange={(v) => {
                    commitSnapshot();
                    updatePost({ scanlinesEnabled: v });
                  }}
                />
                {recipe.post.scanlinesEnabled && (
                  <>
                    <SliderRow
                      label="Opacidade"
                      value={recipe.post.scanlinesOpacity}
                      {...POST_BOUNDS.scanlinesOpacity}
                      defaultValue={DEFAULT_POST.scanlinesOpacity}
                      onStartDrag={commitSnapshot}
                      onChange={(v) => updatePost({ scanlinesOpacity: v })}
                    />
                    <SliderRow
                      label="Espaçamento"
                      value={recipe.post.scanlinesSpacing}
                      {...POST_BOUNDS.scanlinesSpacing}
                      unit="px"
                      defaultValue={DEFAULT_POST.scanlinesSpacing}
                      onStartDrag={commitSnapshot}
                      onChange={(v) => updatePost({ scanlinesSpacing: v })}
                    />
                    <SliderRow
                      label="Curvatura CRT"
                      value={recipe.post.crtCurve}
                      {...POST_BOUNDS.crtCurve}
                      defaultValue={DEFAULT_POST.crtCurve}
                      onStartDrag={commitSnapshot}
                      onChange={(v) => updatePost({ crtCurve: v })}
                    />
                  </>
                )}
              </div>
            </div>
          )}

          {/* MÁSCARA */}
          {activeTab === 'mask' && (
            <div className="space-y-4">
              {!selectedLayer ? (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)] p-4 text-center text-xs text-[var(--ink-3)]">
                  Selecione uma camada para configurar sua máscara.
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-[var(--ink-1)]">
                      Máscara · {getLayerDisplayName(selectedLayer)}
                    </h2>
                    <button
                      type="button"
                      onClick={() => resetLayerMask(selectedLayer.id)}
                      className="kino-pill flex h-8 w-8 items-center justify-center text-[var(--ink-2)] hover:text-[var(--ink-1)]"
                      aria-label="Resetar máscara"
                    >
                      <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {(['none', 'radial', 'linear', 'luma'] as MaskSettings['mode'][]).map((mode) => {
                      const sel = selectedLayer.mask.mode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          aria-pressed={sel}
                          onClick={() => {
                            commitSnapshot();
                            updateLayerMask(selectedLayer.id, { mode });
                          }}
                          className={`h-9 rounded-full border text-xs font-semibold transition ${
                            sel
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'border-[var(--border-subtle)] bg-[var(--pill-bg)] text-[var(--ink-2)]'
                          }`}
                        >
                          {MASK_MODE_LABELS[mode]}
                        </button>
                      );
                    })}
                  </div>

                  {selectedLayer.mask.mode !== 'none' && (
                    <div className="space-y-3 pt-1">
                      {(selectedLayer.mask.mode === 'radial' || selectedLayer.mask.mode === 'linear') && (
                        <p className="rounded-2xl bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--ink-2)]">
                          Arraste a mira <strong className="text-[var(--accent)]">+</strong> direto na foto para posicionar a máscara.
                        </p>
                      )}
                      {selectedLayer.mask.mode === 'radial' && (
                        <SliderRow
                          label="Raio"
                          value={selectedLayer.mask.radius}
                          {...MASK_BOUNDS.radius}
                          defaultValue={DEFAULT_MASK.radius}
                          onStartDrag={commitSnapshot}
                          onChange={(v) => updateLayerMask(selectedLayer.id, { radius: v })}
                        />
                      )}
                      {selectedLayer.mask.mode === 'linear' && (
                        <SliderRow
                          label="Ângulo"
                          value={selectedLayer.mask.angle}
                          {...MASK_BOUNDS.angle}
                          unit="°"
                          defaultValue={DEFAULT_MASK.angle}
                          onStartDrag={commitSnapshot}
                          onChange={(v) => updateLayerMask(selectedLayer.id, { angle: v })}
                        />
                      )}
                      {selectedLayer.mask.mode === 'luma' && (
                        <>
                          <SliderRow
                            label="Luminância Mínima"
                            value={selectedLayer.mask.lumaMin}
                            {...MASK_BOUNDS.lumaMin}
                            defaultValue={DEFAULT_MASK.lumaMin}
                            onStartDrag={commitSnapshot}
                            onChange={(v) => updateLayerMask(selectedLayer.id, { lumaMin: v })}
                          />
                          <SliderRow
                            label="Luminância Máxima"
                            value={selectedLayer.mask.lumaMax}
                            {...MASK_BOUNDS.lumaMax}
                            defaultValue={DEFAULT_MASK.lumaMax}
                            onStartDrag={commitSnapshot}
                            onChange={(v) => updateLayerMask(selectedLayer.id, { lumaMax: v })}
                          />
                        </>
                      )}
                      <SliderRow
                        label="Suavização (Feather)"
                        value={selectedLayer.mask.feather}
                        {...MASK_BOUNDS.feather}
                        defaultValue={DEFAULT_MASK.feather}
                        onStartDrag={commitSnapshot}
                        onChange={(v) => updateLayerMask(selectedLayer.id, { feather: v })}
                      />
                      <ToggleRow
                        label="Inverter Máscara"
                        checked={selectedLayer.mask.invert}
                        onChange={(v) => {
                          commitSnapshot();
                          updateLayerMask(selectedLayer.id, { invert: v });
                        }}
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* PILHA (Visual Kino Flux + bug fixes; deep UX redesign in Backlog) */}
          {activeTab === 'layers' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[var(--ink-1)]">
                  Pilha ({recipe.layers.length}/{MAX_LAYERS})
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    studioMode === 'layers' ? switchToSingleModeSafely() : setStudioMode('layers')
                  }
                  className={`h-8 rounded-full border px-3 text-xs font-semibold ${
                    studioMode === 'layers'
                      ? 'border-[var(--film-tone)] bg-[var(--film-soft)] text-[var(--film-tone)]'
                      : 'border-[var(--border-subtle)] bg-[var(--pill-bg)] text-[var(--ink-2)]'
                  }`}
                >
                  {studioMode === 'layers' ? 'Pilha ativa' : 'Ativar Pilha'}
                </button>
              </div>

              <div className="space-y-2">
                {[...recipe.layers].reverse().map((layer, revIdx) => {
                  const realIdx = recipe.layers.length - 1 - revIdx;
                  const isSel = selectedLayer?.id === layer.id;
                  const isSolo = soloLayerId === layer.id;
                  return (
                    <div
                      key={layer.id}
                      className={`rounded-2xl border p-2.5 transition ${
                        isSel
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-2)]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleLayerEnabled(layer.id)}
                          aria-label={layer.enabled ? 'Ocultar camada' : 'Mostrar camada'}
                          className="kino-pill flex h-8 w-8 shrink-0 items-center justify-center text-[var(--ink-1)]"
                        >
                          {layer.enabled ? (
                            <Eye className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5 text-amber-300" strokeWidth={1.5} aria-hidden="true" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => selectLayer(layer.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="truncate text-xs font-bold text-[var(--ink-1)]">
                            #{realIdx + 1} {getLayerDisplayName(layer)}
                          </div>
                          <div className="font-mono-num text-[11px] text-[var(--ink-3)]">
                            {layer.enabled
                              ? `${Math.round(layer.opacity * 100)}% · ${BLEND_MODE_LABELS[layer.blendMode]}`
                              : 'OCULTA'}
                          </div>
                        </button>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-pressed={isSolo}
                            onClick={() => toggleSoloLayer(layer.id)}
                            aria-label="Isolar camada"
                            className={`h-7 rounded-full px-2 text-[11px] font-bold ${
                              isSolo
                                ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                                : 'bg-[var(--pill-bg)] text-[var(--ink-2)]'
                            }`}
                          >
                            S
                          </button>
                          <button
                            type="button"
                            disabled={realIdx === recipe.layers.length - 1}
                            onClick={() => moveLayer(layer.id, 'up')}
                            aria-label="Subir camada"
                            className="kino-pill flex h-7 w-7 items-center justify-center text-[var(--ink-2)] disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={realIdx === 0}
                            onClick={() => moveLayer(layer.id, 'down')}
                            aria-label="Descer camada"
                            className="kino-pill flex h-7 w-7 items-center justify-center text-[var(--ink-2)] disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={atMaxLayers}
                            onClick={() => duplicateLayer(layer.id)}
                            aria-label="Duplicar camada"
                            className="kino-pill flex h-7 w-7 items-center justify-center text-[var(--ink-2)] disabled:opacity-30"
                          >
                            <Copy className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeLayer(layer.id)}
                            aria-label="Remover camada"
                            className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-3)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger-tone)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* .cube 3D LUT Library */}
              <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-[var(--ink-2)]">LUTs 3D (.cube até 65³)</h3>
                  <button
                    type="button"
                    onClick={() => lutInputRef.current?.click()}
                    className="kino-pill flex h-8 items-center gap-1.5 px-3 text-xs font-semibold text-[var(--lut-tone)]"
                  >
                    <Upload className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>Importar</span>
                  </button>
                </div>

                {luts.length === 0 ? (
                  <p className="text-xs text-[var(--ink-3)]">
                    Importe arquivos .cube (33³ ou 65³) salvos localmente no navegador.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {luts.map((lut) => (
                      <div
                        key={lut.id}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)] px-3 py-2"
                      >
                        <button
                          type="button"
                          disabled={atMaxLayers}
                          onClick={() => {
                            const ok = addLutLayer(lut.id, lut.name);
                            onToast(ok ? `LUT ${lut.name} adicionada.` : `Limite de ${MAX_LAYERS} camadas.`);
                          }}
                          className="min-w-0 flex-1 text-left disabled:opacity-40"
                        >
                          <div className="truncate text-xs font-semibold text-[var(--lut-tone)]">
                            + {lut.name}
                          </div>
                          <div className="font-mono-num text-[11px] text-[var(--ink-3)]">{lut.size}³ · WebGL2 3D</div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteLut(lut.id)}
                          aria-label={`Remover LUT ${lut.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-3)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger-tone)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* CORTE & ENQUADRAMENTO */}
          {activeTab === 'crop' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[var(--ink-1)]">Enquadramento</h2>
                <button
                  type="button"
                  onClick={() => {
                    resetCrop();
                    onToast('Enquadramento restaurado.');
                  }}
                  className="kino-pill flex h-8 items-center gap-1.5 px-3 text-xs font-semibold text-[var(--ink-2)] hover:text-[var(--ink-1)]"
                >
                  <RotateCcw className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                  <span>Resetar</span>
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {CROP_ASPECT_OPTIONS.map((opt) => {
                  const sel = recipe.crop.aspect === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={sel}
                      onClick={() => {
                        commitSnapshot();
                        updateCrop({ aspect: opt.value, panX: 0, panY: 0 });
                      }}
                      className={`font-mono-num h-9 rounded-full border text-xs font-bold transition ${
                        sel
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                          : 'border-[var(--border-subtle)] bg-[var(--pill-bg)] text-[var(--ink-2)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <SliderRow
                label="Endireitar Horizonte"
                value={recipe.crop.rotation}
                {...CROP_BOUNDS.rotation}
                unit="°"
                bipolar
                defaultValue={0}
                onStartDrag={commitSnapshot}
                onChange={(v) => updateCrop({ rotation: v })}
              />

              {recipe.crop.aspect !== 'original' && (
                <>
                  <SliderRow
                    label="Deslocamento Horizontal (Pan X)"
                    value={recipe.crop.panX}
                    {...CROP_BOUNDS.panX}
                    bipolar
                    defaultValue={0}
                    onStartDrag={commitSnapshot}
                    onChange={(v) => updateCrop({ panX: v })}
                  />
                  <SliderRow
                    label="Deslocamento Vertical (Pan Y)"
                    value={recipe.crop.panY}
                    {...CROP_BOUNDS.panY}
                    bipolar
                    defaultValue={0}
                    onStartDrag={commitSnapshot}
                    onChange={(v) => updateCrop({ panY: v })}
                  />
                </>
              )}

              <div className="grid grid-cols-3 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    commitSnapshot();
                    updateCrop({ quarterTurns: (recipe.crop.quarterTurns + 1) % 4 });
                  }}
                  className="kino-pill flex h-10 items-center justify-center gap-1.5 text-xs font-semibold text-[var(--ink-1)]"
                >
                  <RotateCw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  <span>90°</span>
                </button>
                <button
                  type="button"
                  aria-pressed={recipe.crop.flipH}
                  onClick={() => {
                    commitSnapshot();
                    updateCrop({ flipH: !recipe.crop.flipH });
                  }}
                  className={`kino-pill flex h-10 items-center justify-center gap-1.5 text-xs font-semibold ${
                    recipe.crop.flipH
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--ink-1)]'
                  }`}
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  <span>H</span>
                </button>
                <button
                  type="button"
                  aria-pressed={recipe.crop.flipV}
                  onClick={() => {
                    commitSnapshot();
                    updateCrop({ flipV: !recipe.crop.flipV });
                  }}
                  className={`kino-pill flex h-10 items-center justify-center gap-1.5 text-xs font-semibold ${
                    recipe.crop.flipV
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--ink-1)]'
                  }`}
                >
                  <FlipVertical2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  <span>V</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>

      <FilmCatalogModal
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        activeStockId={activeFilmStock?.id ?? null}
        thumbnails={thumbnails}
        onSelectStock={(stockId) => {
          if (selectedLayer?.kind === 'film') {
            changeFilmLayerStock(selectedLayer.id, stockId);
          } else {
            useEditorStore.getState().selectFilmFromDock(stockId);
          }
        }}
      />
    </>
  );
});

export default ControlPanel;
