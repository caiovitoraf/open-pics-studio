import { Plus, SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { getEffectById, PICKABLE_EFFECTS } from '../effects/registry';
import type { ThumbnailMap } from '../engine/ThumbnailGenerator';
import { getSelectedLayer, MAX_LAYERS, useEditorStore } from '../store/useEditorStore';
import type { EffectId } from '../types/editor';
import { toast } from '../ui/toast';
import { CatalogPanel, type CatalogItem } from './CatalogPanel';
import {
  EFFECT_CATEGORY_LABELS,
  EFFECT_FILTER_OPTIONS,
  useLooksUiStore,
  type EffectFilterCategory,
} from './looksUiState';
import type { PanelVariant } from './ToolPanel';

export type { EffectFilterCategory } from './looksUiState';

interface EffectsCatalogPanelProps {
  variant: PanelVariant;
  thumbnails: ThumbnailMap;
  onClose: () => void;
  onRequestThumbScope?: (scope: 'effects' | 'all-films') => void;
}

/** All digital effects, with search, category filter and "+ Empilhar". */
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

  // Shared with the Looks strip: the category picked here is the one it shows on return.
  const category = useLooksUiStore((st) => st.effectCategory);
  const setCategory = useLooksUiStore((st) => st.setEffectCategory);
  const [query, setQuery] = useState('');

  useEffect(() => {
    onRequestThumbScope?.('effects');
  }, [onRequestThumbScope]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PICKABLE_EFFECTS.filter((fx) => {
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

  const handleSelect = (id: EffectId, name: string) => {
    const result = s.applyEffectLook(id);
    if (result === 'limit') {
      toast(`A foto já tem ${MAX_LAYERS} camadas. Tire uma para empilhar outra.`);
    } else if (result === 'added' && s.layersCount >= 1) {
      toast(`${name} adicionado como nova camada.`);
    }
  };

  const items: CatalogItem[] = filtered.map((fx) => {
    const selected = !s.addingLayer && s.activeEffectId === fx.id;
    return {
      id: fx.id,
      label: fx.shortName,
      caption: EFFECT_CATEGORY_LABELS[fx.category],
      thumb: thumbnails[`effect:${fx.id}`],
      selected,
      onSelect: () => handleSelect(fx.id, fx.shortName),
      badge: selected ? (
        <span
          aria-hidden="true"
          className="absolute right-1.5 bottom-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-ink)]"
        >
          <SlidersHorizontal className="h-3 w-3" strokeWidth={2.2} />
        </span>
      ) : undefined,
    };
  });

  const canStack = !s.addingLayer && s.layersCount > 0 && s.layersCount < MAX_LAYERS;

  return (
    <CatalogPanel
      variant={variant}
      title="Efeitos"
      onClose={onClose}
      searchPlaceholder="Buscar efeito"
      query={query}
      onQueryChange={setQuery}
      headerAction={
        canStack && (
          <button
            type="button"
            onClick={() => s.setAddingLayer(true)}
            className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-[var(--radius-control)] bg-[var(--surface-2)] px-2.5 text-[13px] font-semibold text-[var(--accent)] transition-transform duration-[var(--dur-fast,160ms)] active:scale-[0.96] motion-reduce:transition-none [@media(pointer:coarse)]:min-h-[44px]"
          >
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            Empilhar
          </button>
        )
      }
      info={
        s.addingLayer ? (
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
        )
      }
      categoryLabel="Categoria de efeito"
      categories={EFFECT_FILTER_OPTIONS}
      category={category}
      onCategoryChange={(v) => setCategory(v as EffectFilterCategory)}
      items={items}
      emptyText="Nenhum efeito com esse nome."
      desktopColumns={2}
    />
  );
}
