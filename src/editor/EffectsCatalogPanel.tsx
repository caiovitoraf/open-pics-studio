import { ChevronLeft, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { EFFECTS, getEffectById } from '../effects/registry';
import type { ThumbnailMap } from '../engine/ThumbnailGenerator';
import { getSelectedLayer, MAX_LAYERS, useEditorStore } from '../store/useEditorStore';
import type { EffectCategory, EffectId } from '../types/editor';
import { useLooksUiStore, type EffectFilterCategory } from './looksUiState';
import { ChoiceChips } from '../ui/primitives';
import { toast } from '../ui/toast';
import type { PanelVariant } from './ToolPanel';

export type { EffectFilterCategory } from './looksUiState';

const EFFECT_CATEGORY_LABELS: Record<Exclude<EffectCategory, 'all' | 'film'>, string> = {
  glitch: 'Glitch',
  retro: 'Retrô',
  geometry: 'Geometria',
  tactile: 'Impressão',
};

const EFFECT_CHIP_OPTIONS: { value: EffectFilterCategory; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'glitch', label: 'Glitch' },
  { value: 'retro', label: 'Retrô' },
  { value: 'geometry', label: 'Geometria' },
  { value: 'tactile', label: 'Impressão' },
];

interface EffectsCatalogPanelProps {
  variant: PanelVariant;
  thumbnails: ThumbnailMap;
  onClose: () => void;
  onRequestThumbScope?: (scope: 'effects' | 'all-films') => void;
}

function FadeThumbImg({ src }: { src: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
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

/**
 * All 27 digital effects, embedded in the tool panel (never over the photo),
 * with search, category filter and quick "+ Empilhar" action.
 */
export function EffectsCatalogPanel({
  variant,
  thumbnails,
  onClose,
  onRequestThumbScope,
}: EffectsCatalogPanelProps) {
  const s = useEditorStore(
    useShallow((st) => {
      const sel = getSelectedLayer(st.recipe.layers, st.selectedLayerId);
      return {
        layersCount: st.recipe.layers.length,
        addingLayer: st.addingLayer,
        setAddingLayer: st.setAddingLayer,
        applyEffectLook: st.applyEffectLook,
        activeEffectId: sel?.kind === 'effect' && sel.effectId ? sel.effectId : null,
      };
    })
  );

  const category = useLooksUiStore((st) => st.effectCategory);
  const setCategory = useLooksUiStore((st) => st.setEffectCategory);
  const [query, setQuery] = useState('');

  useEffect(() => {
    onRequestThumbScope?.('effects');
  }, [onRequestThumbScope]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return EFFECTS.filter((fx) => {
      if (q) {
        return (
          fx.name.toLowerCase().includes(q) ||
          fx.shortName.toLowerCase().includes(q) ||
          fx.description.toLowerCase().includes(q)
        );
      }
      return category === 'all' ? true : fx.category === category;
    });
  }, [category, query]);

  const activeDef = s.activeEffectId ? getEffectById(s.activeEffectId) : undefined;
  const mobile = variant === 'mobile';

  const handleSelect = (id: EffectId, name: string) => {
    const result = s.applyEffectLook(id);
    if (result === 'limit') {
      toast(`A foto já tem ${MAX_LAYERS} camadas. Tire uma para empilhar outra.`);
    } else if (result === 'added' && s.layersCount >= 1) {
      toast(`${name} adicionado como nova camada.`);
    }
  };

  return (
    <div className={`panel-enter flex flex-col motion-reduce:animate-none ${mobile ? 'h-full' : ''}`}>
      <div className={`flex shrink-0 flex-col gap-1.5 ${mobile ? 'px-3 pt-2' : ''}`}>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="-ml-1 flex min-h-[36px] shrink-0 items-center gap-1 rounded-[var(--radius-control)] pr-2 pl-1 text-[13px] font-semibold text-[var(--ink-1)] hover:bg-[var(--pill-bg)] [@media(pointer:coarse)]:min-h-[44px]"
          >
            <ChevronLeft className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            Efeitos
          </button>

          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-3)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              type="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              placeholder="Buscar efeito"
              aria-label="Buscar efeito"
              className="h-9 w-full rounded-[var(--radius-control)] bg-[var(--surface-2)] pr-9 pl-9 text-base text-[var(--ink-1)] placeholder:text-[var(--ink-3)] lg:text-[13px] [@media(pointer:coarse)]:h-11"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Limpar busca"
                className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-[var(--ink-2)] lg:h-8 lg:w-8"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {!s.addingLayer && s.layersCount > 0 && s.layersCount < MAX_LAYERS && (
            <button
              type="button"
              onClick={() => s.setAddingLayer(true)}
              className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-[var(--radius-control)] bg-[var(--surface-2)] px-2.5 text-[13px] font-semibold text-[var(--accent)] transition-transform duration-[var(--dur-fast,160ms)] active:scale-[0.96] motion-reduce:transition-none [@media(pointer:coarse)]:min-h-[44px]"
            >
              <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              Empilhar
            </button>
          )}
        </div>

        {s.addingLayer ? (
          <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] bg-[var(--accent-soft)] px-3 py-1">
            <span className="truncate text-xs font-semibold text-[var(--ink-1)]">
              Nova camada {s.layersCount + 1}: toque em um efeito
            </span>
            <button
              type="button"
              onClick={() => s.setAddingLayer(false)}
              className="shrink-0 py-1 text-xs font-semibold text-[var(--accent)]"
            >
              Cancelar
            </button>
          </div>
        ) : (
          activeDef && (
            <p className="truncate text-xs text-[var(--ink-2)]">
              <span className="font-semibold text-[var(--ink-1)]">{activeDef.shortName}</span>
              {' · '}
              {EFFECT_CATEGORY_LABELS[activeDef.category]}
              {' · '}
              {activeDef.description}
            </p>
          )
        )}

        <div className={`dock-fade-right ${mobile ? '-mx-3' : '-mx-4'}`}>
          <ChoiceChips
            label="Categoria de efeito"
            value={query ? 'all' : category}
            options={EFFECT_CHIP_OPTIONS}
            onChange={(v) => {
              setQuery('');
              setCategory(v as EffectFilterCategory);
            }}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="px-4 py-6 text-center text-[13px] text-[var(--ink-3)]">
          Nenhum efeito com esse nome.
        </p>
      ) : (
        <div
          className={
            mobile
              ? 'studio-scroll mt-2 grid min-h-0 flex-1 grid-cols-3 content-start gap-x-2 gap-y-3 overflow-y-auto px-3 pb-3'
              : 'mt-3 grid grid-cols-2 gap-x-2.5 gap-y-3'
          }
        >
          {filtered.map((fx, idx) => {
            const sel = !s.addingLayer && s.activeEffectId === fx.id;
            const thumb = thumbnails[`effect:${fx.id}`];
            return (
              <button
                key={fx.id}
                type="button"
                onClick={() => handleSelect(fx.id, fx.shortName)}
                aria-pressed={sel}
                style={idx < 6 ? { animationDelay: `${idx * 25}ms` } : undefined}
                className={`panel-enter group flex flex-col text-left transition-transform duration-[var(--dur-fast,160ms)] active:duration-[var(--dur-press,100ms)] active:scale-[0.96] motion-reduce:animate-none motion-reduce:transition-none motion-reduce:active:scale-100`}
              >
                <span
                  className={`relative block aspect-square w-full overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface-2)] ${
                    sel ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--surface-1)]' : ''
                  }`}
                >
                  {thumb && <FadeThumbImg key={thumb} src={thumb} />}
                  {sel && (
                    <span
                      aria-hidden="true"
                      className="absolute right-1.5 bottom-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-ink)]"
                    >
                      <SlidersHorizontal className="h-3 w-3" strokeWidth={2.2} />
                    </span>
                  )}
                </span>
                <span
                  className={`mt-1 block truncate text-xs ${
                    sel ? 'font-semibold text-[var(--ink-1)]' : 'text-[var(--ink-2)]'
                  }`}
                >
                  {fx.shortName}
                </span>
                <span className="block truncate text-xs text-[var(--ink-3)]">
                  {EFFECT_CATEGORY_LABELS[fx.category]}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
