import {
  Bookmark,
  FileUp,
  Grid2x2,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Star,
  Trash2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { StudioDialog } from '../components/StudioDialog';
import { FILM_STOCKS, getFilmStockById } from '../effects/filmStocks';
import { BUILTIN_PRESETS } from '../effects/presets';
import { EFFECTS, getLayerDisplayName } from '../effects/registry';
import type { StoredLutRecord } from '../engine/lutStorage';
import type { ThumbnailMap } from '../engine/ThumbnailGenerator';
import { getSelectedLayer, MAX_LAYERS, useEditorStore } from '../store/useEditorStore';
import { buildLookTools, type ToolItem } from '../tools/tools';
import type { EffectCategory, EffectLayer, FilmStockId, SavedPreset } from '../types/editor';
import { Button, SegmentedControl } from '../ui/primitives';
import { toast } from '../ui/toast';
import { EffectsCatalogPanel } from './EffectsCatalogPanel';
import { useLooksUiStore, type EffectFilterCategory, type LookSource } from './looksUiState';
import { ToolPanel, type PanelVariant } from './ToolPanel';


export const EFFECT_CATEGORY_LABELS: Record<Exclude<EffectCategory, 'all' | 'film'>, string> = {
  glitch: 'Glitch',
  retro: 'Retrô',
  geometry: 'Geometria',
  tactile: 'Impressão',
};

const EFFECT_FILTER_OPTIONS: { value: EffectFilterCategory; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'glitch', label: 'Glitch' },
  { value: 'retro', label: 'Retrô' },
  { value: 'geometry', label: 'Geometria' },
  { value: 'tactile', label: 'Impressão' },
];

interface LooksPanelProps {
  variant: PanelVariant;
  thumbnails: ThumbnailMap;
  luts: StoredLutRecord[];
  onOpenCatalog: () => void;
  onOpenRecipes: () => void;
  onImportLut: () => void;
  onDeleteLut?: (id: string) => void;
  onRequestThumbScope?: (scope: 'effects' | 'all-films') => void;
  onOpenEffectsCatalog?: () => void;
}

function lookMatches(layer: EffectLayer | null, kind: 'film' | 'effect' | 'lut', id: string): boolean {
  if (!layer) return false;
  if (kind === 'film') return layer.kind === 'film' && layer.film?.stock === id;
  if (kind === 'effect') return layer.kind === 'effect' && layer.effectId === id;
  return layer.kind === 'lut' && layer.lutId === id;
}

function FadeThumbImg({ src }: { src: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <img
      src={src}
      alt=""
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

export function LooksPanel({
  variant,
  thumbnails,
  luts,
  onOpenCatalog,
  onOpenRecipes,
  onImportLut,
  onDeleteLut,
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
      applyLutLook: st.applyLutLook,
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
  const [effectsCatalogOpen, setEffectsCatalogOpen] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [pendingDeleteLut, setPendingDeleteLut] = useState<StoredLutRecord | null>(null);

  useEffect(() => {
    if (source === 'effects') {
      onRequestThumbScope?.('effects');
    } else {
      setEffectsCatalogOpen(false);
    }
  }, [source, onRequestThumbScope]);

  const selected = s.addingLayer ? null : getSelectedLayer(s.layers, s.selectedLayerId);
  const selectedIndex = selected ? s.layers.findIndex((l) => l.id === selected.id) : -1;
  const activeStock = selected?.kind === 'film' ? selected.film?.stock ?? null : null;
  const activeStockDef = activeStock && activeStock !== 'none' ? getFilmStockById(activeStock) : null;

  const essentialFilms = useMemo(() => {
    const featured = FILM_STOCKS.filter((st) => st.featured);
    if (activeStock && activeStock !== 'none' && !featured.some((st) => st.id === activeStock)) {
      return [getFilmStockById(activeStock), ...featured];
    }
    return featured;
  }, [activeStock]);

  const activeEffectId = selected?.kind === 'effect' ? selected.effectId ?? null : null;
  const filteredEffects = useMemo(() => {
    const list = effectCategory === 'all' ? EFFECTS : EFFECTS.filter((e) => e.category === effectCategory);
    // The look you picked always stays in the strip, even under another category.
    const active = activeEffectId ? EFFECTS.find((e) => e.id === activeEffectId) : undefined;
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

  const pick = (kind: 'film' | 'effect' | 'lut', id: string, name: string, lutName?: string) => {
    if (lookMatches(selected, kind, id)) {
      setShowControls(true);
      return;
    }
    const result =
      kind === 'film'
        ? s.applyFilmLook(id as FilmStockId)
        : kind === 'effect'
          ? s.applyEffectLook(id as never)
          : s.applyLutLook(id, lutName ?? name);
    report(result, name);
  };

  const pickOriginal = () => {
    const r = s.removeSelectedLook();
    if (r === 'removed') toast('Look removido.', { label: 'Desfazer', run: s.undo });
  };

  const applyPreset = (p: SavedPreset) => {
    s.applyRecipe(p.recipe);
    toast(`Receita "${p.name}" aplicada.`, { label: 'Desfazer', run: s.undo });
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
          label: 'Redefinir look',
          icon: RotateCcw,
          kind: 'action' as const,
          dirty: false,
          apply: () => s.resetLayerParams(selected.id),
        },
      ]
    : [];

  // ── Inline Effects Catalog ──
  if (effectsCatalogOpen && source === 'effects') {
    return (
      <EffectsCatalogPanel
        variant={variant}
        thumbnails={thumbnails}
        onClose={() => setEffectsCatalogOpen(false)}
        onRequestThumbScope={onRequestThumbScope}
      />
    );
  }

  // ── Mobile: look controls replace the browser (same fixed height) ──
  if (variant === 'mobile' && showControls && selected) {
    return (
      <ToolPanel
        variant="mobile"
        tools={lookTools}
        trailing={trailing}
        scopeKey={selected.id + (selected.film?.stock ?? selected.effectId ?? selected.lutId ?? '')}
        exit={{ label: 'Looks', onExit: () => setShowControls(false) }}
      />
    );
  }

  const sources: { value: LookSource; label: string; ariaLabel?: string }[] = [
    { value: 'films', label: 'Filmes' },
    { value: 'effects', label: 'Efeitos' },
    { value: 'recipes', label: 'Receitas' },
    { value: 'luts', label: 'LUTs' },
    { value: 'favorites', label: '★', ariaLabel: 'Favoritos' },
  ];

  const compactCard = variant === 'mobile' && source === 'effects';
  const originalActive = !s.addingLayer && s.layers.length === 0;
  const cards: React.ReactNode[] = [];
  // "Ver todos" opens the full catalog; it is the first card so the strip itself never hides looks.
  if (source === 'films') {
    cards.push(
      <LookCard
        key="all"
        label="Ver todos"
        icon={Grid2x2}
        onClick={() => {
          onRequestThumbScope?.('all-films');
          onOpenCatalog();
        }}
      />
    );
  } else if (source === 'effects') {
    cards.push(
      <LookCard
        key="all-effects"
        label="Ver todos"
        icon={Grid2x2}
        compact={compactCard}
        onClick={() => (onOpenEffectsCatalog ? onOpenEffectsCatalog() : setEffectsCatalogOpen(true))}
      />
    );
  }
  if (source !== 'recipes') {
    cards.push(
      <LookCard
        key="original"
        label={s.addingLayer ? 'Cancelar' : 'Original'}
        thumb={thumbnails['effect:none']}
        active={originalActive}
        icon={s.addingLayer ? X : undefined}
        compact={compactCard}
        onClick={pickOriginal}
      />
    );
  }
  if (source === 'films' || source === 'favorites') {
    const list =
      source === 'films'
        ? essentialFilms
        : s.favoriteFilms.map(getFilmStockById).filter((f) => f.id !== 'none');
    for (const st of list) {
      cards.push(
        <LookCard
          key={st.id}
          label={st.shortName}
          thumb={thumbnails[`film:${st.id}`]}
          active={lookMatches(selected, 'film', st.id)}
          favorite={s.favoriteFilms.includes(st.id)}
          onClick={() => pick('film', st.id, st.shortName)}
        />
      );
    }
  } else if (source === 'effects') {
    for (const fx of filteredEffects) {
      cards.push(
        <LookCard
          key={fx.id}
          label={fx.shortName}
          caption={compactCard ? undefined : EFFECT_CATEGORY_LABELS[fx.category]}
          thumb={thumbnails[`effect:${fx.id}`]}
          active={lookMatches(selected, 'effect', fx.id)}
          compact={compactCard}
          onClick={() => pick('effect', fx.id, fx.shortName)}
        />
      );
    }
  } else if (source === 'luts') {
    for (const l of luts) {
      cards.push(
        <LookCard
          key={l.id}
          label={l.name}
          caption={`${l.size}³`}
          thumb={thumbnails[`lut:${l.id}`]}
          active={lookMatches(selected, 'lut', l.id)}
          onClick={() => pick('lut', l.id, l.name, l.name)}
        />
      );
    }
    cards.push(<LookCard key="import" label="Importar" caption=".cube" icon={FileUp} onClick={onImportLut} />);
    const activeLut = selected?.kind === 'lut' ? luts.find((l) => l.id === selected.lutId) : undefined;
    if (activeLut && onDeleteLut) {
      cards.push(
        <LookCard
          key="delete"
          label="Apagar LUT"
          icon={Trash2}
          onClick={() => setPendingDeleteLut(activeLut)}
        />
      );
    }
  } else {
    for (const p of [...s.customPresets, ...BUILTIN_PRESETS]) {
      const firstFilm = p.recipe.layers.find((l) => l.kind === 'film' && l.film)?.film?.stock;
      const thumb = thumbnails[`preset:${p.id}`] ?? (firstFilm ? thumbnails[`film:${firstFilm}`] : undefined);
      cards.push(
        <LookCard
          key={p.id}
          label={p.name}
          caption={p.builtIn ? undefined : 'Sua'}
          thumb={thumb}
          onClick={() => applyPreset(p)}
        />
      );
    }
    cards.push(<LookCard key="save" label="Salvar receita" icon={Bookmark} onClick={onOpenRecipes} />);
  }

  const canAddLayer = !s.addingLayer && s.layers.length > 0 && s.layers.length < MAX_LAYERS;

  const contextLine = s.addingLayer ? (
    <div className="flex h-6 items-center justify-between gap-2 rounded-[var(--radius-control)] bg-[var(--accent-soft)] px-2.5">
      <span className="truncate text-[13px] font-semibold text-[var(--ink-1)]">
        Nova camada {s.layers.length + 1}: escolha um look
      </span>
      <button
        type="button"
        onClick={() => s.setAddingLayer(false)}
        className="flex min-h-[44px] shrink-0 items-center px-1 text-[13px] font-semibold text-[var(--accent)] lg:min-h-0"
      >
        Cancelar
      </button>
    </div>
  ) : s.layers.length > 1 && selected ? (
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
        {variant === 'mobile' && canAddLayer && (
          <button
            type="button"
            onClick={() => s.setAddingLayer(true)}
            className="flex min-h-[44px] items-center gap-0.5 px-1 text-[13px] font-semibold text-[var(--accent)]"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            Camada
          </button>
        )}
        <button
          type="button"
          onClick={() => s.setEditorTab('layers')}
          className="flex min-h-[44px] items-center px-1 text-[13px] font-semibold text-[var(--ink-2)] hover:text-[var(--ink-1)] lg:min-h-0"
        >
          Camadas
        </button>
      </div>
    </div>
  ) : (
    <div className="flex h-6 items-center justify-between gap-2 px-1">
      <p className="min-w-0 flex-1 truncate text-[13px] text-[var(--ink-3)]">
        {activeStockDef
          ? `${activeStockDef.era} · ${activeStockDef.description}`
          : selected
            ? 'Toque de novo no look aplicado para ajustar.'
            : 'Escolha um look para sua foto.'}
      </p>
      {variant === 'mobile' && canAddLayer && (
        <button
          type="button"
          onClick={() => s.setAddingLayer(true)}
          className="flex min-h-[44px] shrink-0 items-center gap-0.5 px-1 text-[13px] font-semibold text-[var(--accent)]"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          Camada
        </button>
      )}
    </div>
  );

  const effectCategoryChips = source === 'effects' && (
    <div
      role="radiogroup"
      aria-label="Categoria de efeito"
      className={`dock-scroll dock-fade-right flex shrink-0 items-center gap-1.5 overflow-x-auto ${
        variant === 'mobile' ? '-mx-3 h-7 px-3' : ''
      }`}
    >
      {EFFECT_FILTER_OPTIONS.map((opt) => {
        const sel = effectCategory === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={sel}
            onClick={() => setEffectCategory(opt.value)}
            className="flex h-7 shrink-0 items-center justify-center rounded-full [@media(pointer:coarse)]:-my-2 [@media(pointer:coarse)]:h-11"
          >
            <span
              className={`flex h-7 items-center rounded-full px-3 text-xs font-semibold transition-colors ${
                sel
                  ? 'bg-[var(--ink-1)] text-[var(--surface-0)]'
                  : 'bg-[var(--surface-2)] text-[var(--ink-2)] hover:text-[var(--ink-1)]'
              }`}
            >
              {opt.label}
            </span>
          </button>
        );
      })}
    </div>
  );

  const deleteLutDialog = (
    <StudioDialog
      open={Boolean(pendingDeleteLut)}
      onClose={() => setPendingDeleteLut(null)}
      title="Apagar LUT?"
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" block onClick={() => setPendingDeleteLut(null)}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            block
            onClick={() => {
              if (pendingDeleteLut) {
                onDeleteLut?.(pendingDeleteLut.id);
                setPendingDeleteLut(null);
              }
            }}
          >
            Apagar LUT
          </Button>
        </div>
      }
    >
      <p className="text-sm text-[var(--ink-2)]">
        A LUT <span className="font-semibold text-[var(--ink-1)]">{pendingDeleteLut?.name}</span> será removida deste
        aparelho e as camadas que a usam serão tiradas da edição.
      </p>
    </StudioDialog>
  );

  if (variant === 'desktop') {
    return (
      <div className="space-y-4">
        {contextLine}
        <SegmentedControl label="Tipo de look" value={source} options={sources} onChange={setSource} />
        {effectCategoryChips}
        <div className="grid grid-cols-4 gap-x-2 gap-y-3">{cards}</div>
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
            <Plus className="h-4 w-4" aria-hidden="true" /> Empilhar outro look como nova camada
          </button>
        )}
        {deleteLutDialog}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-1 overflow-hidden px-3 pt-1.5">
      <div className="shrink-0">{contextLine}</div>
      <div className="shrink-0">
        <SegmentedControl label="Tipo de look" value={source} options={sources} onChange={setSource} />
      </div>
      {effectCategoryChips}
      <div
        ref={stripRef}
        className="dock-scroll dock-fade-right -mx-3 flex min-h-0 flex-1 snap-x items-start gap-2 overflow-x-auto px-3 pt-1"
      >
        {cards}
      </div>
      {deleteLutDialog}
    </div>
  );
}

interface LookCardProps {
  label: string;
  caption?: string;
  thumb?: string;
  swatch?: [string, string, string];
  icon?: LucideIcon;
  active?: boolean;
  favorite?: boolean;
  compact?: boolean;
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
  compact,
  onClick,
}: LookCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`group flex shrink-0 snap-start flex-col items-center gap-1 transition-transform duration-[var(--dur-fast,160ms)] [transition-timing-function:var(--ease-out,cubic-bezier(0.22,1,0.36,1))] active:duration-[var(--dur-press,100ms)] active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100 ${
        compact ? 'w-[60px]' : 'w-[72px]'
      }`}
    >
      <span
        className={`relative block overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface-2)] ${
          compact ? 'h-[50px] w-[50px]' : 'h-[68px] w-[68px]'
        } ${active ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--surface-1)]' : ''}`}
      >
        {thumb ? (
          <FadeThumbImg key={thumb} src={thumb} />
        ) : Icon ? (
          <span className="flex h-full w-full items-center justify-center text-[var(--ink-2)]">
            <Icon className={compact ? 'h-5 w-5' : 'h-6 w-6'} strokeWidth={1.75} aria-hidden="true" />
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
      {compact ? (
        <span
          className={`w-full truncate text-center text-xs leading-[14px] ${
            active ? 'font-semibold text-[var(--ink-1)]' : 'text-[var(--ink-2)]'
          }`}
        >
          {label}
        </span>
      ) : (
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
      )}
    </button>
  );
}
