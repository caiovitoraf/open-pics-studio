import {
  Bookmark,
  Grid2x2,
  Layers,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Star,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { getFilmStockById, PICKABLE_FILMS, type FilmStockDefinition } from '../effects/filmStocks';
import { BUILTIN_PRESETS } from '../effects/presets';
import { getEffectById, getLayerDisplayName, PICKABLE_EFFECTS } from '../effects/registry';
import type { ThumbnailMap } from '../engine/ThumbnailGenerator';
import { getSelectedLayer, MAX_LAYERS, stampPhotoDate, useEditorStore } from '../store/useEditorStore';
import { buildLookTools, type ToolItem } from '../tools/tools';
import type { EffectLayer, FilmStockId, SavedPreset } from '../types/editor';
import { FadeThumbImg } from '../ui/FadeThumbImg';
import { PinnedStrip } from '../ui/PinnedStrip';
import { ChoiceChips, SegmentedControl } from '../ui/primitives';
import { toast } from '../ui/toast';
import {
  EFFECT_CATEGORY_LABELS,
  EFFECT_FILTER_OPTIONS,
  useLooksUiStore,
  type EffectFilterCategory,
  type LookSource,
} from './looksUiState';
import { ToolPanel, type PanelVariant } from './ToolPanel';



interface LooksPanelProps {
  variant: PanelVariant;
  thumbnails: ThumbnailMap;
  onOpenCatalog: () => void;
  onOpenRecipes: () => void;
  onRequestThumbScope?: (scope: 'effects' | 'all-films') => void;
  onOpenEffectsCatalog?: () => void;
}

function lookMatches(layer: EffectLayer | null, kind: 'film' | 'effect', id: string): boolean {
  if (!layer) return false;
  if (kind === 'film') return layer.kind === 'film' && layer.film?.stock === id;
  return layer.kind === 'effect' && layer.effectId === id;
}

export function LooksPanel({
  variant,
  thumbnails,
  onOpenCatalog,
  onOpenRecipes,
  onRequestThumbScope,
  onOpenEffectsCatalog,
}: LooksPanelProps) {
  const s = useEditorStore(
    useShallow((st) => ({
      layers: st.recipe.layers,
      selectedLayerId: st.selectedLayerId,
      addingLayer: st.addingLayer,
      favoriteFilms: st.favoriteFilms,
      customPresets: st.customPresets,
      applyFilmLook: st.applyFilmLook,
      applyEffectLook: st.applyEffectLook,
      removeSelectedLook: st.removeSelectedLook,
      applyRecipe: st.applyRecipe,
      setAddingLayer: st.setAddingLayer,
      setEditorTab: st.setEditorTab,
      toggleFavoriteFilm: st.toggleFavoriteFilm,
      resetLayerParams: st.resetLayerParams,
      updateLayer: st.updateLayer,
      updateLayerFilm: st.updateLayerFilm,
      updateLayerParam: st.updateLayerParam,
      updateLayerMask: st.updateLayerMask,
      undo: st.undo,
    }))
  );
  const { source, setSource, effectCategory, setEffectCategory } = useLooksUiStore();
  const stripRef = useRef<HTMLDivElement>(null);
  const [showControls, setShowControls] = useState(false);

  useEffect(() => {
    if (source === 'effects') onRequestThumbScope?.('effects');
    else if (source === 'films') onRequestThumbScope?.('all-films');
  }, [source, onRequestThumbScope]);

  const selected = s.addingLayer ? null : getSelectedLayer(s.layers, s.selectedLayerId);
  const selectedIndex = selected ? s.layers.findIndex((l) => l.id === selected.id) : -1;
  const activeStock = selected?.kind === 'film' ? selected.film?.stock ?? null : null;
  const activeStockDef = activeStock && activeStock !== 'none' ? getFilmStockById(activeStock) : null;

  // Every film is in the strip: the popular ones first, then the rest of the catalog.
  const stripFilms = useMemo(() => {
    const films = PICKABLE_FILMS;
    return [...films.filter((st) => st.featured), ...films.filter((st) => !st.featured)];
  }, []);

  const activeEffectId = selected?.kind === 'effect' ? selected.effectId ?? null : null;
  const filteredEffects = useMemo(() => {
    const list =
      effectCategory === 'all' ? PICKABLE_EFFECTS : PICKABLE_EFFECTS.filter((e) => e.category === effectCategory);
    // The look you picked always stays in the strip, even under another category.
    const active = activeEffectId ? getEffectById(activeEffectId) : undefined;
    return active && !list.includes(active) ? [active, ...list] : list;
  }, [effectCategory, activeEffectId]);

  // Coming back from a catalog (or picking a look there): bring the selected card into view.
  const activeKey = selected ? `${selected.id}:${selected.film?.stock ?? selected.effectId ?? selected.lutId ?? ''}` : '';
  useEffect(() => {
    const strip = stripRef.current;
    const card = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!strip || !card) return;
    const left = card.offsetLeft - strip.clientWidth / 2 + card.clientWidth / 2;
    strip.scrollTo({ left: Math.max(0, left), behavior: 'instant' as ScrollBehavior });
  }, [activeKey, source, effectCategory]);

  const report = (result: string, name: string) => {
    if (result === 'limit') toast(`Limite de ${MAX_LAYERS} camadas atingido.`);
    else if (result === 'added' && s.layers.length >= 1) toast(`${name} adicionado como nova camada.`);
  };

  const pick = (kind: 'film' | 'effect', id: string, name: string) => {
    if (lookMatches(selected, kind, id)) {
      setShowControls(true);
      return;
    }
    const result = kind === 'film' ? s.applyFilmLook(id as FilmStockId) : s.applyEffectLook(id as never);
    report(result, name);
  };

  const pickOriginal = () => {
    const r = s.removeSelectedLook();
    if (r === 'removed') toast('Estilo removido.', { label: 'Desfazer', run: s.undo });
  };

  const applyPreset = (p: SavedPreset) => {
    const date = useEditorStore.getState().photoDate;
    s.applyRecipe({ ...p.recipe, layers: stampPhotoDate(p.recipe.layers, date) });
    toast(`"${p.name}" aplicado.`, { label: 'Desfazer', run: s.undo });
  };

  const lookTools: ToolItem[] = selected ? buildLookTools(selected, s) : [];
  const trailing: ToolItem[] = selected
    ? [
        ...(selected.kind === 'film' && selected.film
          ? [
              {
                id: 'look.fav',
                label: s.favoriteFilms.includes(selected.film.stock) ? 'Favorito' : 'Favoritar',
                icon: Star,
                kind: 'action' as const,
                dirty: s.favoriteFilms.includes(selected.film.stock),
                apply: () => s.toggleFavoriteFilm(selected.film!.stock),
              },
            ]
          : []),
        {
          id: 'look.reset',
          label: 'Redefinir estilo',
          icon: RotateCcw,
          kind: 'action' as const,
          dirty: false,
          apply: () => s.resetLayerParams(selected.id),
        },
      ]
    : [];

  // ── Mobile: look controls replace the browser (same fixed height) ──
  if (variant === 'mobile' && showControls && selected) {
    return (
      <ToolPanel
        variant="mobile"
        tools={lookTools}
        trailing={trailing}
        scopeKey={selected.id + (selected.film?.stock ?? selected.effectId ?? selected.lutId ?? '')}
        exit={{ label: 'Estilos', onExit: () => setShowControls(false) }}
      />
    );
  }

  const sources: { value: LookSource; label: string; ariaLabel?: string }[] = [
    { value: 'films', label: 'Filmes' },
    { value: 'effects', label: 'Efeitos' },
    { value: 'ready', label: 'Prontos' },
    { value: 'mine', label: 'Meus' },
  ];

  const large = variant === 'mobile';
  const originalActive = !s.addingLayer && s.layers.length === 0;
  const cards: React.ReactNode[] = [];
  // The action card of each source (Ver todos, Salvar) is pinned at the
  // start of the strip, so it never needs a scroll back.
  const lead: React.ReactNode =
    source === 'films' ? (
      <LookCard
        large={large}
        key="all"
        label="Ver todos"
        icon={Grid2x2}
        onClick={() => {
          onRequestThumbScope?.('all-films');
          onOpenCatalog();
        }}
      />
    ) : source === 'effects' ? (
      <LookCard
        large={large}
        key="all-effects"
        label={variant === 'mobile' && effectCategory !== 'all' ? EFFECT_CATEGORY_LABELS[effectCategory] : 'Ver todos'}
        caption={variant === 'mobile' && effectCategory !== 'all' ? 'Filtro' : undefined}
        icon={Grid2x2}
        onClick={() => onOpenEffectsCatalog?.()}
      />
    ) : source === 'mine' ? (
      <LookCard large={large} key="save" label="Salvar o meu" icon={Bookmark} onClick={onOpenRecipes} />
    ) : null;
  if (source !== 'ready') {
    cards.push(
      <LookCard
        large={large}
        key="original"
        label={s.addingLayer ? 'Cancelar' : 'Original'}
        thumb={thumbnails['effect:none']}
        active={originalActive}
        icon={s.addingLayer ? X : undefined}
        onClick={pickOriginal}
      />
    );
  }
  const presetCard = (p: SavedPreset) => {
    const firstFilm = p.recipe.layers.find((l) => l.kind === 'film' && l.film)?.film?.stock;
    const thumb = thumbnails[`preset:${p.id}`] ?? (firstFilm ? thumbnails[`film:${firstFilm}`] : undefined);
    return <LookCard large={large} key={p.id} label={p.name} thumb={thumb} onClick={() => applyPreset(p)} />;
  };
  const filmCard = (st: FilmStockDefinition) => (
    <LookCard
      large={large}
      key={st.id}
      label={st.shortName}
      thumb={thumbnails[`film:${st.id}`]}
      active={lookMatches(selected, 'film', st.id)}
      favorite={s.favoriteFilms.includes(st.id)}
      onClick={() => pick('film', st.id, st.shortName)}
    />
  );
  if (source === 'films') {
    for (const st of stripFilms) cards.push(filmCard(st));
  } else if (source === 'effects') {
    for (const fx of filteredEffects) {
      cards.push(
        <LookCard
          large={large}
          key={fx.id}
          label={fx.shortName}
          caption={EFFECT_CATEGORY_LABELS[fx.category]}
          thumb={thumbnails[`effect:${fx.id}`]}
          active={lookMatches(selected, 'effect', fx.id)}
          onClick={() => pick('effect', fx.id, fx.shortName)}
        />
      );
    }
  } else if (source === 'ready') {
    for (const p of BUILTIN_PRESETS) cards.push(presetCard(p));
  } else {
    // "Meus": what you saved and the films you starred, in one place.
    for (const p of s.customPresets) cards.push(presetCard(p));
    for (const st of s.favoriteFilms.map(getFilmStockById).filter((f) => f.id !== 'none')) cards.push(filmCard(st));
  }
  const mineEmpty = source === 'mine' && s.customPresets.length === 0 && s.favoriteFilms.length === 0;

  const canAddLayer = !s.addingLayer && s.layers.length > 0 && s.layers.length < MAX_LAYERS;

  // Phone: the "new layer" notice floats above the panel (NewLayerPopup) instead of pushing the strip down.
  const contextLine = s.addingLayer ? (variant === 'mobile' ? null : (
    <div className="flex h-6 items-center justify-between gap-2 rounded-[var(--radius-control)] bg-[var(--accent-soft)] px-2.5">
      <span className="truncate text-[13px] font-semibold text-[var(--ink-1)]">
        Nova camada {s.layers.length + 1}: escolha um estilo
      </span>
      <button
        type="button"
        onClick={() => s.setAddingLayer(false)}
        className="flex min-h-[44px] shrink-0 items-center px-1 text-[13px] font-semibold text-[var(--accent)] lg:min-h-0"
      >
        Cancelar
      </button>
    </div>
  )) : s.layers.length > 1 && selected && variant === 'desktop' ? (
    <div className="flex h-6 items-center justify-between gap-2 px-1 text-[13px] text-[var(--ink-2)]">
      <button
        type="button"
        onClick={() => s.setEditorTab('layers')}
        className="flex min-h-[44px] min-w-0 flex-1 items-center gap-1 text-left lg:min-h-0"
      >
        <span className="truncate">
          Camada {selectedIndex + 1}/{s.layers.length} ·{' '}
          <span className="font-semibold text-[var(--ink-1)]">{getLayerDisplayName(selected)}</span>
        </span>
      </button>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => s.setEditorTab('layers')}
          className="flex min-h-[44px] items-center px-1 text-[13px] font-semibold text-[var(--ink-2)] hover:text-[var(--ink-1)] lg:min-h-0"
        >
          Camadas
        </button>
      </div>
    </div>
  ) : variant === 'mobile' ? null : (
    <div className="flex h-6 items-center justify-between gap-2 px-1">
      <p className="min-w-0 flex-1 truncate text-[13px] text-[var(--ink-3)]">
        {activeStockDef
          ? `${activeStockDef.era} · ${activeStockDef.description}`
          : selected
            ? 'Toque de novo no estilo aplicado para ajustar.'
            : 'Escolha um estilo para sua foto.'}
      </p>
    </div>
  );

  const effectCategoryChips = variant === 'desktop' && source === 'effects' && (
    <ChoiceChips
      label="Categoria de efeito"
      value={effectCategory}
      options={EFFECT_FILTER_OPTIONS}
      onChange={(v) => setEffectCategory(v as EffectFilterCategory)}
      className="shrink-0"
    />
  );

  if (variant === 'desktop') {
    return (
      <div className="space-y-4">
        {contextLine}
        <SegmentedControl label="Tipo de estilo" value={source} options={sources} onChange={setSource} />
        {effectCategoryChips}
        <div className="grid grid-cols-4 gap-x-2 gap-y-3">
          {lead}
          {cards}
        </div>
        {mineEmpty && <p className="text-[13px] text-[var(--ink-3)]">{MINE_EMPTY_HINT}</p>}
        {selected && (
          <section className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
            <div className="space-y-0.5">
              <h3 className="text-sm font-semibold text-[var(--ink-1)]">
                Ajustes de {getLayerDisplayName(selected)}
              </h3>
              {activeStockDef && (
                <p className="truncate text-xs text-[var(--ink-3)]">
                  {activeStockDef.era} · {activeStockDef.description}
                </p>
              )}
            </div>
            <ToolPanel variant="desktop" tools={lookTools} trailing={trailing} />
          </section>
        )}
        {canAddLayer && (
          <button
            type="button"
            onClick={() => s.setAddingLayer(true)}
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--accent)]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> Empilhar outro estilo como nova camada
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-1 overflow-hidden px-3 pt-1.5">
      {contextLine && <div className="shrink-0">{contextLine}</div>}
      <div className="flex h-11 shrink-0 items-center gap-1">
        <SegmentedControl label="Tipo de estilo" value={source} options={sources} onChange={setSource} className="min-w-0 flex-1" fit />
        {canAddLayer && (
          <button
            type="button"
            onClick={() => s.setAddingLayer(true)}
            aria-label="Adicionar camada com outro estilo"
            title="Adicionar camada"
            className="relative flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-full text-[var(--accent)] active:bg-[var(--surface-2)]"
          >
            <Layers className="h-[22px] w-[22px]" strokeWidth={1.75} aria-hidden="true" />
            <Plus
              className="absolute top-1.5 right-1.5 h-3.5 w-3.5 rounded-full bg-[var(--surface-1)]"
              strokeWidth={2.5}
              aria-hidden="true"
            />
          </button>
        )}
      </div>
      <PinnedStrip ref={stripRef} lead={lead} gap="gap-2" inset="px-3" className="-mx-3 pt-1">
        {cards}
        {mineEmpty && (
          <p className="flex w-44 shrink-0 items-center self-start pt-6 text-[13px] leading-snug text-[var(--ink-3)]">
            {MINE_EMPTY_HINT}
          </p>
        )}
      </PinnedStrip>
    </div>
  );
}

/**
 * Phone only: while choosing the style of a new layer, a small card floats over the bottom of the
 * photo, right above the panel. It never changes the panel's layout.
 */
export function NewLayerPopup({ className = '' }: { className?: string }) {
  const { addingLayer, layersCount, editorTab, setAddingLayer } = useEditorStore(
    useShallow((st) => ({
      addingLayer: st.addingLayer,
      layersCount: st.recipe.layers.length,
      editorTab: st.editorTab,
      setAddingLayer: st.setAddingLayer,
    }))
  );
  if (!addingLayer || editorTab !== 'looks') return null;
  return (
    <div role="status" aria-live="polite" className={`pointer-events-none flex justify-center ${className}`}>
      <div className="panel-enter pointer-events-auto flex max-w-[92vw] items-center gap-3 rounded-[var(--radius-control)] bg-[var(--surface-3)] py-1 pr-1 pl-3.5 text-[13px] text-[var(--ink-1)] shadow-xl">
        <Layers className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={1.75} aria-hidden="true" />
        <span className="min-w-0 truncate font-semibold">Camada {layersCount + 1}: escolha um estilo</span>
        <button
          type="button"
          onClick={() => setAddingLayer(false)}
          className="h-11 shrink-0 rounded-lg px-3 text-[13px] font-semibold text-[var(--accent)] active:bg-[var(--pill-bg)]"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}

/**
 * Phone only, with 2+ layers: which layer the Estilos strip is editing, as a small chip over the
 * top-left of the photo (the panel's height never changes). Tap to open Camadas.
 */
export function LayerChip({ className = '' }: { className?: string }) {
  const { layers, selectedLayerId, addingLayer, editorTab, setEditorTab } = useEditorStore(
    useShallow((st) => ({
      layers: st.recipe.layers,
      selectedLayerId: st.selectedLayerId,
      addingLayer: st.addingLayer,
      editorTab: st.editorTab,
      setEditorTab: st.setEditorTab,
    }))
  );
  const selected = getSelectedLayer(layers, selectedLayerId);
  if (editorTab !== 'looks' || addingLayer || layers.length < 2 || !selected) return null;
  const index = layers.findIndex((l) => l.id === selected.id);
  return (
    <button
      type="button"
      onClick={() => setEditorTab('layers')}
      aria-label={`Editando a camada ${index + 1} de ${layers.length}, ${getLayerDisplayName(selected)}. Abrir Camadas`}
      className={`flex h-11 max-w-[70vw] items-center ${className}`}
    >
      <span className="flex h-8 min-w-0 items-center gap-1.5 rounded-full bg-[var(--surface-3)] px-3 text-xs text-[var(--ink-2)] shadow-lg active:scale-[0.96]">
        <Layers className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <span className="truncate">
          Camada {index + 1}/{layers.length} · <span className="font-semibold text-[var(--ink-1)]">{getLayerDisplayName(selected)}</span>
        </span>
      </span>
    </button>
  );
}

const MINE_EMPTY_HINT = 'Salve a edição atual ou marque filmes com a estrela para vê-los aqui.';

interface LookCardProps {
  label: string;
  caption?: string;
  thumb?: string;
  swatch?: [string, string, string];
  icon?: LucideIcon;
  active?: boolean;
  favorite?: boolean;
  /** Bigger thumbnail for the phone strip, which has the height to spare. */
  large?: boolean;
  onClick: () => void;
}

export function LookCard({
  label,
  caption,
  thumb,
  swatch,
  icon: Icon,
  active,
  favorite,
  large,
  onClick,
}: LookCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`group flex shrink-0 flex-col items-center gap-1 transition-transform duration-[var(--dur-fast,160ms)] [transition-timing-function:var(--ease-out,cubic-bezier(0.22,1,0.36,1))] active:duration-[var(--dur-press,100ms)] active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100 ${
        large ? 'w-[84px]' : 'w-[72px]'
      }`}
    >
      <span
        className={`relative block overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface-2)] ${
          large ? 'h-[80px] w-[80px]' : 'h-[68px] w-[68px]'
        } ${active ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--surface-1)]' : ''}`}
      >
        {thumb ? (
          <FadeThumbImg key={thumb} src={thumb} lazy={false} />
        ) : Icon ? (
          <span className="flex h-full w-full items-center justify-center text-[var(--ink-2)]">
            <Icon className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
          </span>
        ) : swatch ? (
          <span className="flex h-full w-full" aria-hidden="true">
            {swatch.map((c, i) => (
              <span key={i} className="h-full flex-1" style={{ backgroundColor: c }} />
            ))}
          </span>
        ) : (
          <span className="block h-full w-full bg-[var(--surface-2)]" />
        )}
        {favorite && (
          <Star
            className="absolute top-1 right-1 h-3.5 w-3.5 fill-[var(--accent)] text-[var(--accent)]"
            aria-hidden="true"
          />
        )}
        {active && (
          <span
            aria-hidden="true"
            className="absolute right-1 bottom-1 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-ink)]"
          >
            <SlidersHorizontal className="h-3 w-3" strokeWidth={2.2} />
          </span>
        )}
      </span>
      <span className="flex h-[28px] w-full flex-col justify-start">
        <span
          className={`w-full text-center text-xs leading-[14px] ${
            caption ? 'truncate' : 'line-clamp-2'
          } ${active ? 'font-semibold text-[var(--ink-1)]' : 'text-[var(--ink-2)]'}`}
        >
          {label}
        </span>
        {caption && (
          <span className="w-full truncate text-center text-xs leading-[14px] text-[var(--ink-3)]">
            {caption}
          </span>
        )}
      </span>
    </button>
  );
}
