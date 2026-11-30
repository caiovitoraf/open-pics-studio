import { Bookmark, FileUp, Grid2x2, Plus, RotateCcw, Star, Trash2, X, type LucideIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { BUILTIN_PRESETS } from '../effects/presets';
import { FILM_STOCKS, getFilmStockById } from '../effects/filmStocks';
import { EFFECTS, getLayerDisplayName } from '../effects/registry';
import type { StoredLutRecord } from '../engine/lutStorage';
import type { ThumbnailMap } from '../engine/ThumbnailGenerator';
import { getSelectedLayer, MAX_LAYERS, useEditorStore } from '../store/useEditorStore';
import { buildLookTools, type ToolItem } from '../tools/tools';
import type { EffectCategory, EffectLayer, FilmStockId, SavedPreset } from '../types/editor';
import { SegmentedControl } from '../ui/primitives';
import { toast } from '../ui/toast';
import { ToolPanel, type PanelVariant } from './ToolPanel';

type LookSource = 'films' | 'effects' | 'recipes' | 'favorites' | 'luts';

export const EFFECT_CATEGORY_LABELS: Record<Exclude<EffectCategory, 'all' | 'film'>, string> = {
  glitch: 'Glitch',
  retro: 'Retrô',
  geometry: 'Geometria',
  tactile: 'Impressão',
};
const EFFECT_ORDER: Exclude<EffectCategory, 'all' | 'film'>[] = ['glitch', 'retro', 'geometry', 'tactile'];

interface LooksPanelProps {
  variant: PanelVariant;
  thumbnails: ThumbnailMap;
  luts: StoredLutRecord[];
  onOpenCatalog: () => void;
  onOpenRecipes: () => void;
  onImportLut: () => void;
  onDeleteLut?: (id: string) => void;
}

function lookMatches(layer: EffectLayer | null, kind: 'film' | 'effect' | 'lut', id: string): boolean {
  if (!layer) return false;
  if (kind === 'film') return layer.kind === 'film' && layer.film?.stock === id;
  if (kind === 'effect') return layer.kind === 'effect' && layer.effectId === id;
  return layer.kind === 'lut' && layer.lutId === id;
}

export function LooksPanel({ variant, thumbnails, luts, onOpenCatalog, onOpenRecipes, onImportLut, onDeleteLut }: LooksPanelProps) {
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
  const [source, setSource] = useState<LookSource>('films');
  const [showControls, setShowControls] = useState(false);

  const selected = s.addingLayer ? null : getSelectedLayer(s.layers, s.selectedLayerId);
  const selectedIndex = selected ? s.layers.findIndex((l) => l.id === selected.id) : -1;
  const activeStock = selected?.kind === 'film' ? selected.film?.stock ?? null : null;

  const quickFilms = useMemo(() => {
    const picked: FilmStockId[] = [];
    const add = (id: FilmStockId) => {
      if (id !== 'none' && !picked.includes(id)) picked.push(id);
    };
    if (activeStock) add(activeStock);
    s.favoriteFilms.forEach(add);
    FILM_STOCKS.forEach((st) => st.featured && add(st.id));
    return picked.slice(0, 16).map(getFilmStockById);
  }, [activeStock, s.favoriteFilms]);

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

  const sources: { value: LookSource; label: string }[] = [
    { value: 'films', label: 'Filmes' },
    { value: 'effects', label: 'Efeitos' },
    { value: 'recipes', label: 'Receitas' },
    ...(luts.length > 0 ? [{ value: 'luts' as const, label: 'LUTs' }] : []),
    { value: 'favorites', label: '★' },
  ];

  const originalActive = !s.addingLayer && s.layers.length === 0;
  const cards: React.ReactNode[] = [];
  if (source !== 'recipes') {
    cards.push(
      <LookCard
        key="original"
        label={s.addingLayer ? 'Cancelar' : 'Original'}
        thumb={thumbnails['effect:none']}
        active={originalActive}
        icon={s.addingLayer ? X : undefined}
        onClick={pickOriginal}
      />
    );
  }
  if (source === 'films' || source === 'favorites') {
    const list = source === 'films' ? quickFilms : s.favoriteFilms.map(getFilmStockById).filter((f) => f.id !== 'none');
    for (const st of list) {
      cards.push(
        <LookCard
          key={st.id}
          label={st.shortName}
          thumb={thumbnails[`film:${st.id}`]}
          swatch={st.swatch}
          active={lookMatches(selected, 'film', st.id)}
          favorite={s.favoriteFilms.includes(st.id)}
          onClick={() => pick('film', st.id, st.shortName)}
        />
      );
    }
    if (source === 'films') {
      cards.push(<LookCard key="all" label={`Ver todos (${FILM_STOCKS.length - 1})`} icon={Grid2x2} onClick={onOpenCatalog} />);
    }
  } else if (source === 'effects') {
    for (const cat of EFFECT_ORDER) {
      for (const fx of EFFECTS.filter((e) => e.category === cat)) {
        cards.push(
          <LookCard
            key={fx.id}
            label={fx.shortName}
            caption={EFFECT_CATEGORY_LABELS[cat]}
            thumb={thumbnails[`effect:${fx.id}`]}
            active={lookMatches(selected, 'effect', fx.id)}
            onClick={() => pick('effect', fx.id, fx.shortName)}
          />
        );
      }
    }
  } else if (source === 'luts') {
    for (const l of luts) {
      cards.push(
        <LookCard
          key={l.id}
          label={l.name}
          caption={`${l.size}³`}
          active={lookMatches(selected, 'lut', l.id)}
          swatch={['#1f2937', '#4ade80', '#111827']}
          onClick={() => pick('lut', l.id, l.name, l.name)}
        />
      );
    }
    cards.push(<LookCard key="import" label="Importar .cube" icon={FileUp} onClick={onImportLut} />);
    const activeLut = selected?.kind === 'lut' ? luts.find((l) => l.id === selected.lutId) : undefined;
    if (activeLut && onDeleteLut) {
      cards.push(
        <LookCard
          key="delete"
          label="Apagar LUT"
          icon={Trash2}
          onClick={() => {
            if (window.confirm(`Apagar a LUT "${activeLut.name}" deste aparelho? As camadas que a usam serão removidas.`)) {
              onDeleteLut(activeLut.id);
            }
          }}
        />
      );
    }
  } else {
    for (const p of [...s.customPresets, ...BUILTIN_PRESETS]) {
      const firstFilm = p.recipe.layers.find((l) => l.kind === 'film' && l.film)?.film?.stock;
      const sw = firstFilm ? getFilmStockById(firstFilm).swatch : (['#262628', '#3f3f46', '#18181b'] as [string, string, string]);
      const thumb = firstFilm ? thumbnails[`film:${firstFilm}`] : undefined;
      cards.push(
        <LookCard key={p.id} label={p.name} caption={p.builtIn ? undefined : 'Sua'} thumb={thumb} swatch={sw} onClick={() => applyPreset(p)} />
      );
    }
    cards.push(<LookCard key="save" label="Salvar receita" icon={Bookmark} onClick={onOpenRecipes} />);
  }

  const contextLine = s.addingLayer ? (
    <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] bg-[var(--accent-soft)] px-3 py-1.5">
      <span className="truncate text-[13px] font-semibold text-[var(--ink-1)]">
        Nova camada {s.layers.length + 1}: escolha um look
      </span>
      <button type="button" onClick={() => s.setAddingLayer(false)} className="shrink-0 text-[13px] font-semibold text-[var(--accent)]">
        Cancelar
      </button>
    </div>
  ) : s.layers.length > 1 && selected ? (
    <button
      type="button"
      onClick={() => s.setEditorTab('layers')}
      className="flex w-full items-center justify-between gap-2 px-1 text-left text-[13px] text-[var(--ink-2)]"
    >
      <span className="truncate">
        Editando camada {selectedIndex + 1} de {s.layers.length} · <span className="font-semibold text-[var(--ink-1)]">{getLayerDisplayName(selected)}</span>
      </span>
      <span className="shrink-0 font-semibold text-[var(--accent)]">Camadas</span>
    </button>
  ) : (
    <p className="truncate px-1 text-[13px] text-[var(--ink-3)]">
      {selected ? 'Toque de novo no look aplicado para ajustar.' : 'Escolha um look para sua foto.'}
    </p>
  );

  if (variant === 'desktop') {
    return (
      <div className="space-y-4">
        {contextLine}
        <SegmentedControl label="Tipo de look" value={source} options={sources} onChange={setSource} />
        <div className="grid grid-cols-4 gap-x-2 gap-y-3">{cards}</div>
        {selected && (
          <section className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
            <h3 className="text-sm font-semibold text-[var(--ink-1)]">Ajustes de {getLayerDisplayName(selected)}</h3>
            <ToolPanel variant="desktop" tools={lookTools} trailing={trailing} />
          </section>
        )}
        {!s.addingLayer && s.layers.length > 0 && s.layers.length < MAX_LAYERS && (
          <button
            type="button"
            onClick={() => s.setAddingLayer(true)}
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--accent)]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> Empilhar outro look como nova camada
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-2 px-3 pt-2">
      <div className="h-7 shrink-0">{contextLine}</div>
      <SegmentedControl label="Tipo de look" value={source} options={sources} onChange={setSource} className="shrink-0" />
      <div className="dock-scroll dock-fade-right -mx-3 flex min-h-0 flex-1 snap-x items-start gap-2 overflow-x-auto px-3 pt-1">
        {cards}
      </div>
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
  onClick: () => void;
}

export function LookCard({ label, caption, thumb, swatch, icon: Icon, active, favorite, onClick }: LookCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="group flex w-[72px] shrink-0 snap-start flex-col items-center gap-1"
    >
      <span
        className={`relative block h-[68px] w-[68px] overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface-2)] ${
          active ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--surface-1)]' : ''
        }`}
      >
        {thumb ? (
          <img src={thumb} alt="" className="h-full w-full object-cover" draggable={false} />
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
          <span className="block h-full w-full animate-pulse bg-[var(--surface-3)]" />
        )}
        {favorite && (
          <Star className="absolute top-1 right-1 h-3.5 w-3.5 fill-[var(--accent)] text-[var(--accent)]" aria-hidden="true" />
        )}
      </span>
      <span className={`w-full truncate text-center text-xs ${active ? 'font-semibold text-[var(--ink-1)]' : 'text-[var(--ink-2)]'}`}>
        {label}
      </span>
      {caption && <span className="-mt-1 w-full truncate text-center text-xs text-[var(--ink-3)]">{caption}</span>}
    </button>
  );
}
