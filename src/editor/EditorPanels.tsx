import {
  ChevronLeft,
  Crop,
  Eye,
  EyeOff,
  FileUp,
  FlipHorizontal2,
  FlipVertical2,
  GripVertical,
  Layers,
  Plus,
  RotateCcw,
  RectangleHorizontal,
  RectangleVertical,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { TickDial } from '../components/SliderControl';
import { StudioDialog } from '../components/StudioDialog';
import { CROP_ASPECT_PAIRS, isPortraitAspect, turnAspect } from '../effects/controlSchemas';
import { getLayerDisplayName } from '../effects/registry';
import { computeCropGeometry } from '../engine/cropMath';
import type { StoredLutRecord } from '../engine/lutStorage';
import type { ThumbnailMap } from '../engine/ThumbnailGenerator';
import {
  getSelectedLayer,
  hasActivePost,
  hasNonDefaultCrop,
  hasNonDefaultPre,
  MAX_LAYERS,
  useEditorStore,
  type EditorTab,
} from '../store/useEditorStore';
import { buildAdjustTools, buildLayerTools, buildTextureTools, STRAIGHTEN, type ToolItem } from '../tools/tools';
import type { CropSettings, EffectLayer, HslChannelId, LoadedImageMeta } from '../types/editor';
import { Button, ChoiceChips, IconButton, SegmentedControl } from '../ui/primitives';
import { toast } from '../ui/toast';
import { EffectsCatalogPanel } from './EffectsCatalogPanel';
import { FilmCatalogPanel } from './FilmCatalogPanel';
import { LooksPanel } from './LooksPanel';
import { ToolPanel, type PanelVariant } from './ToolPanel';

export const EDITOR_TABS: { id: EditorTab; label: string; icon: LucideIcon }[] = [
  { id: 'looks', label: 'Looks', icon: Sparkles },
  { id: 'adjust', label: 'Ajustar', icon: SlidersHorizontal },
  { id: 'texture', label: 'Textura', icon: Sparkles },
  { id: 'crop', label: 'Cortar', icon: Crop },
  { id: 'layers', label: 'Camadas', icon: Layers },
];

/** Tab bar: icon + word. "Changed" dot only where it means something. */
export function EditorTabBar({ orientation = 'bottom' }: { orientation?: 'bottom' | 'top' }) {
  const { tab, lastTabViaKeyboard, setTab, pre, post, crop, layerCount } = useEditorStore(
    useShallow((s) => ({
      tab: s.editorTab,
      lastTabViaKeyboard: s.lastTabViaKeyboard,
      setTab: s.setEditorTab,
      pre: s.recipe.pre,
      post: s.recipe.post,
      crop: s.recipe.crop,
      layerCount: s.recipe.layers.length,
    }))
  );
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const changed: Partial<Record<EditorTab, boolean>> = {
    adjust: hasNonDefaultPre(pre),
    texture: hasActivePost(post),
    crop: hasNonDefaultCrop(crop),
  };
  const activeIdx = Math.max(
    0,
    EDITOR_TABS.findIndex((t) => t.id === tab)
  );

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % EDITOR_TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + EDITOR_TABS.length) % EDITOR_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = EDITOR_TABS.length - 1;
    if (nextIdx === null) return;
    e.preventDefault();
    setTab(EDITOR_TABS[nextIdx].id, true);
    tabRefs.current[nextIdx]?.focus();
  };

  return (
    <nav
      className={
        orientation === 'bottom'
          ? 'pb-safe px-safe flex shrink-0 border-t border-[var(--border-subtle)] bg-[var(--surface-1)]'
          : 'flex shrink-0 border-b border-[var(--border-subtle)]'
      }
    >
      <div role="tablist" aria-label="Ferramentas" className="relative flex w-full">
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute left-0 flex justify-center ${
            orientation === 'bottom' ? 'top-0' : 'bottom-0'
          } ${
            lastTabViaKeyboard
              ? 'transition-none'
              : 'transition-transform duration-[var(--dur-base,220ms)] [transition-timing-function:var(--ease-in-out,cubic-bezier(0.65,0,0.35,1))] motion-reduce:transition-none'
          }`}
          style={{
            width: `${100 / EDITOR_TABS.length}%`,
            transform: `translate3d(${activeIdx * 100}%, 0, 0)`,
          }}
        >
          <span className="h-[3px] w-8 rounded-full bg-[var(--accent)]" />
        </span>
        {EDITOR_TABS.map((t, idx) => {
          const sel = t.id === tab;
          const Icon = t.id === 'texture' ? TextureIcon : t.icon;
          const isChanged = changed[t.id];
          return (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              tabIndex={sel ? 0 : -1}
              aria-selected={sel}
              aria-label={isChanged ? `${t.label}, alterado` : t.label}
              onClick={() => setTab(t.id, false)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 transition-colors ${
                sel ? 'text-[var(--ink-1)]' : 'text-[var(--ink-3)] hover:text-[var(--ink-2)]'
              }`}
            >
              <span className="relative">
                <Icon className="h-[22px] w-[22px]" strokeWidth={sel ? 2 : 1.75} aria-hidden="true" />
                {isChanged && (
                  <span aria-hidden="true" className="absolute -top-0.5 -right-1.5 h-2 w-2 rounded-full bg-[var(--accent)]" />
                )}
                {t.id === 'layers' && layerCount > 1 && (
                  <span aria-hidden="true" className="font-mono-num absolute -top-1.5 -right-3 rounded-full bg-[var(--surface-3)] px-1 text-xs leading-4 text-[var(--ink-1)]">
                    {layerCount}
                  </span>
                )}
              </span>
              <span className={`text-xs ${sel ? 'font-semibold' : ''}`}>{t.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

/** Lucide has no "grain" glyph: a small dotted square reads as texture. */
function TextureIcon(props: React.SVGProps<SVGSVGElement> & { strokeWidth?: number }) {
  const { strokeWidth = 1.75, ...rest } = props;
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" {...rest}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
      {[7.5, 12, 16.5].flatMap((y, r) =>
        [7.5, 12, 16.5].map((x, c) => <circle key={`${r}${c}`} cx={x + (r % 2 ? 1.2 : 0)} cy={y} r="0.9" fill="currentColor" stroke="none" />)
      )}
    </svg>
  );
}

export interface EditorPanelsProps {
  variant: PanelVariant;
  thumbnails: ThumbnailMap;
  luts: StoredLutRecord[];
  imageMeta: LoadedImageMeta | null;
  onOpenCatalog: () => void;
  onOpenRecipes: () => void;
  onImportLut: () => void;
  onDeleteLut?: (id: string) => void;
  onRequestThumbScope?: (scope: 'effects' | 'all-films') => void;
  catalogOpen?: boolean;
  onCloseCatalog?: () => void;
  /** Effects catalog: lifted here so the mobile panel grows like the film catalog. */
  effectsCatalogOpen?: boolean;
  onOpenEffectsCatalog?: () => void;
  onCloseEffectsCatalog?: () => void;
}

/** The content of the current tab. Mobile: fixed height box. Desktop: scrolling sidebar section. */
export function EditorPanels(props: EditorPanelsProps) {
  const tab = useEditorStore((s) => s.editorTab);
  switch (tab) {
    case 'looks':
      if (props.catalogOpen && props.onCloseCatalog) {
        return <FilmCatalogPanel variant={props.variant} thumbnails={props.thumbnails} onClose={props.onCloseCatalog} />;
      }
      if (props.effectsCatalogOpen && props.onCloseEffectsCatalog) {
        return (
          <EffectsCatalogPanel
            variant={props.variant}
            thumbnails={props.thumbnails}
            onClose={props.onCloseEffectsCatalog}
            onRequestThumbScope={props.onRequestThumbScope}
          />
        );
      }
      return (
        <LooksPanel
          variant={props.variant}
          thumbnails={props.thumbnails}
          luts={props.luts}
          onOpenCatalog={props.onOpenCatalog}
          onOpenRecipes={props.onOpenRecipes}
          onImportLut={props.onImportLut}
          onDeleteLut={props.onDeleteLut}
          onRequestThumbScope={props.onRequestThumbScope}
          onOpenEffectsCatalog={props.onOpenEffectsCatalog}
        />
      );
    case 'adjust':
      return <AdjustPanel variant={props.variant} />;
    case 'texture':
      return <TexturePanel variant={props.variant} />;
    case 'crop':
      return <CropPanel variant={props.variant} imageMeta={props.imageMeta} />;
    case 'layers':
      return <LayersPanel variant={props.variant} thumbnails={props.thumbnails} onImportLut={props.onImportLut} />;
  }
}

function resetTool(label: string, run: () => void, undo: () => void): ToolItem {
  return {
    id: 'reset-all',
    label,
    icon: RotateCcw,
    kind: 'action',
    dirty: false,
    apply: () => {
      run();
      toast('Valores redefinidos.', { label: 'Desfazer', run: undo });
    },
  };
}

function AdjustPanel({ variant }: { variant: PanelVariant }) {
  const {
    pre,
    updatePre,
    resetPre,
    undo,
    eyedropperActive,
    setEyedropperActive,
    setHslChannel,
    resetHsl,
    setToneCurve,
    resetToneCurve,
  } = useEditorStore(
    useShallow((s) => ({
      pre: s.recipe.pre,
      updatePre: s.updatePre,
      resetPre: s.resetPre,
      undo: s.undo,
      eyedropperActive: s.eyedropperActive,
      setEyedropperActive: s.setEyedropperActive,
      setHslChannel: s.setHslChannel,
      resetHsl: s.resetHsl,
      setToneCurve: s.setToneCurve,
      resetToneCurve: s.resetToneCurve,
    }))
  );
  const [activeHslChannel, setActiveHslChannel] = useState<HslChannelId>('red');

  return (
    <ToolPanel
      variant={variant}
      tools={buildAdjustTools(pre, updatePre, {
        eyedropperActive,
        setEyedropperActive,
        activeHslChannel,
        setActiveHslChannel,
        setHslChannel,
        resetHsl,
        setToneCurve,
        resetToneCurve,
      })}
      trailing={hasNonDefaultPre(pre) ? [resetTool('Redefinir tudo', resetPre, undo)] : []}
    />
  );
}

function TexturePanel({ variant }: { variant: PanelVariant }) {
  const { post, filmHasHalation, updatePost, resetPost, undo } = useEditorStore(
    useShallow((s) => ({
      post: s.recipe.post,
      filmHasHalation: s.recipe.layers.some(
        (l) => l.enabled && l.kind === 'film' && l.film && l.film.halation > 0 && !l.film.colorOnly
      ),
      updatePost: s.updatePost,
      resetPost: s.resetPost,
      undo: s.undo,
    }))
  );
  return (
    <ToolPanel
      variant={variant}
      tools={buildTextureTools(post, updatePost, filmHasHalation)}
      trailing={hasActivePost(post) ? [resetTool('Tirar tudo', resetPost, undo)] : []}
    />
  );
}


function CropPanel({ variant, imageMeta }: { variant: PanelVariant; imageMeta: LoadedImageMeta | null }) {
  const { crop, updateCrop, resetCrop, commitSnapshot, beginGesture, endGesture, undo } = useEditorStore(
    useShallow((s) => ({
      crop: s.recipe.crop,
      updateCrop: s.updateCrop,
      resetCrop: s.resetCrop,
      commitSnapshot: s.commitSnapshot,
      beginGesture: s.beginGesture,
      endGesture: s.endGesture,
      undo: s.undo,
    }))
  );
  const out = imageMeta ? computeCropGeometry(imageMeta.width, imageMeta.height, crop) : null;
  const change = (patch: Partial<CropSettings>) => {
    commitSnapshot();
    updateCrop(patch);
  };
  // Shapes follow the photo (standing photo → standing shapes) until the person turns them.
  const [portraitPick, setPortraitPick] = useState<boolean | null>(null);
  const photoPortrait = out ? out.outHeight > out.outWidth : false;
  const portrait = isPortraitAspect(crop.aspect) ?? portraitPick ?? photoPortrait;
  const options = [
    { value: 'original' as const, label: 'Original' },
    { value: '1:1' as const, label: '1:1' },
    ...CROP_ASPECT_PAIRS.map(([p, l]) => {
      const value = portrait ? p : l;
      return { value, label: value.replace('.', ',') };
    }),
  ];
  const turnShapes = () => {
    setPortraitPick(!portrait);
    const turned = turnAspect(crop.aspect);
    if (turned !== crop.aspect) change({ aspect: turned, panX: 0, panY: 0 });
  };

  const actions = (
    <div className="flex h-11 items-center gap-1 px-3">
      <IconButton icon={RotateCw} label="Girar 90°" onClick={() => change({ quarterTurns: (crop.quarterTurns + 1) % 4 })} />
      <IconButton icon={FlipHorizontal2} label="Espelhar na horizontal" active={crop.flipH} aria-pressed={crop.flipH} onClick={() => change({ flipH: !crop.flipH })} />
      <IconButton icon={FlipVertical2} label="Espelhar na vertical" active={crop.flipV} aria-pressed={crop.flipV} onClick={() => change({ flipV: !crop.flipV })} />
      <IconButton
        icon={portrait ? RectangleHorizontal : RectangleVertical}
        label={portrait ? 'Proporções deitadas' : 'Proporções em pé'}
        onClick={turnShapes}
      />
      <span className="font-mono-num ml-auto text-xs text-[var(--ink-3)]">{out ? `${out.outWidth} × ${out.outHeight} px` : ''}</span>
      <IconButton
        icon={RotateCcw}
        label="Redefinir corte"
        disabled={!hasNonDefaultCrop(crop)}
        onClick={() => {
          resetCrop();
          toast('Corte redefinido.', { label: 'Desfazer', run: undo });
        }}
      />
    </div>
  );

  const ruler = (
    <TickDial
      label="Endireitar"
      value={crop.rotation}
      min={STRAIGHTEN.min}
      max={STRAIGHTEN.max}
      step={STRAIGHTEN.step}
      unit="°"
      defaultValue={0}
      dragWidthPx={STRAIGHTEN.rulerLength}
      onStartDrag={beginGesture}
      onEndDrag={endGesture}
      onChange={(v) => updateCrop({ rotation: v })}
    />
  );

  if (variant === 'desktop') {
    return (
      <div className="space-y-4">
        <div className="space-y-1.5">
          <span className="block text-[13px] font-medium text-[var(--ink-2)]">Proporção</span>
          <div className="-mx-4">
            <ChoiceChips label="Proporção" value={crop.aspect} options={options} onChange={(v) => change({ aspect: v as CropSettings['aspect'] })} />
          </div>
        </div>
        <div className="-mx-4">{ruler}</div>
        <div className="-mx-3">{actions}</div>
        <p className="text-xs text-[var(--ink-3)]">Arraste a foto para escolher o enquadramento.</p>
      </div>
    );
  }

  return (
    // 2 + 36 (chips) + 100 (ruler) + 44 (actions) = 182, inside the 184 px panel; nothing may shrink.
    <div className="flex h-full flex-col overflow-hidden pt-0.5 [&>*]:shrink-0">
      <ChoiceChips label="Proporção" value={crop.aspect} options={options} onChange={(v) => change({ aspect: v as CropSettings['aspect'] })} />
      {ruler}
      {actions}
    </div>
  );
}

function LayersPanel({
  variant,
  thumbnails,
  onImportLut,
}: {
  variant: PanelVariant;
  thumbnails: ThumbnailMap;
  onImportLut: () => void;
}) {
  const s = useEditorStore(
    useShallow((st) => ({
      layers: st.recipe.layers,
      selectedLayerId: st.selectedLayerId,
      soloLayerId: st.soloLayerId,
      selectLayer: st.selectLayer,
      setAddingLayer: st.setAddingLayer,
      setEditorTab: st.setEditorTab,
      toggleLayerEnabled: st.toggleLayerEnabled,
      toggleSoloLayer: st.toggleSoloLayer,
      moveLayer: st.moveLayer,
      reorderLayer: st.reorderLayer,
      renameLayer: st.renameLayer,
      duplicateLayer: st.duplicateLayer,
      removeLayer: st.removeLayer,
      updateLayer: st.updateLayer,
      updateLayerFilm: st.updateLayerFilm,
      updateLayerParam: st.updateLayerParam,
      updateLayerMask: st.updateLayerMask,
      undo: st.undo,
    }))
  );
  const [detail, setDetail] = useState(false);
  const [renaming, setRenaming] = useState<EffectLayer | null>(null);
  const [draftName, setDraftName] = useState('');
  // Drag to reorder: the row follows the finger, the others make room, one undo step on drop.
  const [drag, setDrag] = useState<{ id: string; from: number; startY: number; dy: number; rowH: number } | null>(null);
  const selected = getSelectedLayer(s.layers, s.selectedLayerId);
  const full = s.layers.length >= MAX_LAYERS;

  const addLayer = () => {
    s.setAddingLayer(true);
    s.setEditorTab('looks');
  };

  // One-tap delete, right on the row (and inside the layer tools): undo is in the toast.
  const removeLayer = (layer: EffectLayer) => {
    s.removeLayer(layer.id);
    setDetail(false);
    toast(`Camada "${getLayerDisplayName(layer)}" removida.`, { label: 'Desfazer', run: s.undo });
  };

  const openRename = (layer: EffectLayer) => {
    setDraftName(layer.name ?? '');
    setRenaming(layer);
  };
  const saveRename = () => {
    if (renaming) s.renameLayer(renaming.id, draftName);
    setRenaming(null);
  };
  const renameDialog = (
    <StudioDialog
      open={Boolean(renaming)}
      onClose={() => setRenaming(null)}
      title="Renomear camada"
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" block onClick={() => setRenaming(null)}>
            Cancelar
          </Button>
          <Button variant="primary" block onClick={saveRename}>
            Salvar
          </Button>
        </div>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveRename();
        }}
        className="space-y-2"
      >
        <input
          autoFocus
          value={draftName}
          maxLength={40}
          onChange={(e) => setDraftName(e.target.value)}
          placeholder={renaming ? getLayerDisplayName({ ...renaming, name: undefined }) : ''}
          aria-label="Nome da camada"
          className="h-11 w-full rounded-[var(--radius-control)] bg-[var(--surface-2)] px-3 text-base text-[var(--ink-1)] outline-none placeholder:text-[var(--ink-3)] focus:ring-2 focus:ring-[var(--accent)] lg:text-sm"
        />
        <p className="text-xs text-[var(--ink-3)]">Deixe vazio para usar o nome do look.</p>
      </form>
    </StudioDialog>
  );

  const layerTools = (layer: EffectLayer): ToolItem[] => {
    const idx = s.layers.findIndex((l) => l.id === layer.id);
    return buildLayerTools(layer, s, {
      moveUp: idx < s.layers.length - 1 ? () => s.moveLayer(layer.id, 'up') : undefined,
      moveDown: idx > 0 ? () => s.moveLayer(layer.id, 'down') : undefined,
      duplicate: full ? undefined : () => s.duplicateLayer(layer.id),
      rename: () => openRename(layer),
      toggleSolo: () => s.toggleSoloLayer(layer.id),
      isSolo: s.soloLayerId === layer.id,
      remove: () => removeLayer(layer),
    });
  };

  if (s.layers.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-[13px] text-[var(--ink-2)]">Sua foto ainda não tem camadas. Adicione um look para começar.</p>
        <div className="flex gap-2">
          <Button variant="primary" size="sm" icon={Plus} onClick={addLayer}>
            Adicionar look
          </Button>
          <Button variant="secondary" size="sm" icon={FileUp} onClick={onImportLut}>
            Importar LUT
          </Button>
        </div>
      </div>
    );
  }

  if (variant === 'mobile' && detail && selected) {
    return (
      <>
        <ToolPanel
          variant="mobile"
          tools={layerTools(selected)}
          scopeKey={selected.id}
          exit={{ label: 'Camadas', onExit: () => setDetail(false) }}
        />
        {renameDialog}
      </>
    );
  }

  const ordered = [...s.layers].reverse();
  const canDrag = ordered.length > 1;
  // Where the dragged row would land (in list order, top = 0) and how far each row shifts.
  const dragTarget = drag
    ? Math.max(0, Math.min(ordered.length - 1, drag.from + Math.round(drag.dy / drag.rowH)))
    : -1;
  const rowShift = (pos: number): number => {
    if (!drag) return 0;
    if (pos === drag.from) return drag.dy;
    if (drag.from < dragTarget && pos > drag.from && pos <= dragTarget) return -drag.rowH;
    if (drag.from > dragTarget && pos < drag.from && pos >= dragTarget) return drag.rowH;
    return 0;
  };
  const list = (
    <ul className="space-y-1" aria-label="Camadas, a de cima primeiro">
      {ordered.map((layer, pos) => {
        const idx = s.layers.findIndex((l) => l.id === layer.id);
        const dragging = drag?.id === layer.id;
        const sel = selected?.id === layer.id;
        const thumbKey =
          layer.kind === 'film' && layer.film
            ? `film:${layer.film.stock}`
            : layer.kind === 'effect' && layer.effectId
              ? `effect:${layer.effectId}`
              : layer.kind === 'lut' && layer.lutId
                ? `lut:${layer.lutId}`
                : '';
        const kindLabel = layer.kind === 'film' ? 'Filme' : layer.kind === 'effect' ? 'Efeito' : 'LUT';
        return (
          <li
            key={layer.id}
            style={drag ? { transform: `translateY(${rowShift(pos)}px)` } : undefined}
            className={`relative ${
              dragging
                ? 'z-10'
                : drag
                  ? 'transition-transform duration-[var(--dur-fast,160ms)] [transition-timing-function:var(--ease-out,cubic-bezier(0.22,1,0.36,1))] motion-reduce:transition-none'
                  : ''
            }`}
          >
            <div
              className={`flex items-center gap-1 rounded-[var(--radius-control)] pr-1 ${
                sel || dragging ? 'bg-[var(--surface-3)]' : 'hover:bg-[var(--pill-bg)]'
              } ${canDrag ? '' : 'pl-1.5'}`}
            >
              {canDrag && (
                <span
                  role="button"
                  tabIndex={0}
                  aria-label={`Mover ${getLayerDisplayName(layer)}: arraste, ou use as setas`}
                  className="flex h-11 w-8 shrink-0 cursor-grab touch-none items-center justify-center text-[var(--ink-3)] active:cursor-grabbing"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    const row = e.currentTarget.closest('li');
                    setDrag({ id: layer.id, from: pos, startY: e.clientY, dy: 0, rowH: (row?.offsetHeight ?? 52) + 4 });
                  }}
                  onPointerMove={(e) => {
                    if (!drag || drag.id !== layer.id) return;
                    setDrag({ ...drag, dy: e.clientY - drag.startY });
                  }}
                  onPointerUp={() => {
                    if (drag && drag.id === layer.id && dragTarget !== drag.from) {
                      s.reorderLayer(layer.id, ordered.length - 1 - dragTarget);
                    }
                    setDrag(null);
                  }}
                  onPointerCancel={() => setDrag(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowUp' && idx < s.layers.length - 1) {
                      e.preventDefault();
                      s.moveLayer(layer.id, 'up');
                    } else if (e.key === 'ArrowDown' && idx > 0) {
                      e.preventDefault();
                      s.moveLayer(layer.id, 'down');
                    }
                  }}
                >
                  <GripVertical className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  s.selectLayer(layer.id);
                  setDetail(true);
                }}
                className="flex min-w-0 flex-1 items-center gap-3 py-1.5 pr-1.5 text-left"
                aria-current={sel}
              >
                <span className="block h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-[var(--surface-2)]">
                  {thumbKey && thumbnails[thumbKey] && (
                    <img src={thumbnails[thumbKey]} alt="" className="h-full w-full object-cover transition-opacity duration-150 motion-reduce:transition-none" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className={`block truncate text-sm ${layer.enabled ? 'font-semibold text-[var(--ink-1)]' : 'text-[var(--ink-3)] line-through'}`}>
                    {getLayerDisplayName(layer)}
                  </span>
                  <span className="block truncate text-xs text-[var(--ink-3)]">
                    {idx + 1}. {kindLabel} · {Math.round(layer.opacity * 100)}%
                    {layer.mask.mode !== 'none' ? ' · com máscara' : ''}
                    {s.soloLayerId === layer.id ? ' · só esta' : ''}
                  </span>
                </span>
              </button>
              <IconButton
                icon={layer.enabled ? Eye : EyeOff}
                label={layer.enabled ? `Ocultar ${getLayerDisplayName(layer)}` : `Mostrar ${getLayerDisplayName(layer)}`}
                onClick={() => s.toggleLayerEnabled(layer.id)}
              />
              <IconButton
                icon={Trash2}
                label={`Apagar ${getLayerDisplayName(layer)}`}
                onClick={() => removeLayer(layer)}
              />
              {variant === 'mobile' && (
                <IconButton
                  icon={ChevronLeft}
                  className="rotate-180"
                  label={`Ajustar ${getLayerDisplayName(layer)}`}
                  onClick={() => {
                    s.selectLayer(layer.id);
                    setDetail(true);
                  }}
                />
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );

  const header = (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[13px] text-[var(--ink-2)]">
        {s.layers.length} de {MAX_LAYERS} camadas
      </span>
      <div className="flex gap-1">
        <IconButton icon={FileUp} label="Importar LUT .cube" size="sm" onClick={onImportLut} disabled={full} />
        <Button variant="primary" size="sm" icon={Plus} onClick={addLayer} disabled={full}>
          Adicionar
        </Button>
      </div>
    </div>
  );

  if (variant === 'desktop') {
    return (
      <div className="space-y-4">
        {renameDialog}
        {header}
        {list}
        {selected && (
          <section className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
            <h3 className="text-sm font-semibold text-[var(--ink-1)]">Camada: {getLayerDisplayName(selected)}</h3>
            {!selected.enabled && (
              <p className="rounded-[var(--radius-control)] bg-[var(--warning-soft)] px-3 py-2 text-xs text-[var(--warning-tone)]">
                Esta camada está oculta e não aparece na foto.
              </p>
            )}
            <ToolPanel variant="desktop" tools={layerTools(selected)} />
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-2 px-3 pt-2">
      {header}
      <div className={`studio-scroll min-h-0 flex-1 ${drag ? 'overflow-hidden' : 'overflow-y-auto'}`}>{list}</div>
      {renameDialog}
    </div>
  );
}

export { SegmentedControl };
