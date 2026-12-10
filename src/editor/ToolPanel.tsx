import { CalendarDays, ChevronLeft, SlidersHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CurveEditor } from '../components/CurveEditor';
import { ColorRow, SelectRow, SliderRow, TickDial, ToggleRow } from '../components/SliderControl';
import { useEditorStore } from '../store/useEditorStore';
import type { ToolItem, ToolValue } from '../tools/tools';
import { photoDateToParams, paramsToIsoDate } from '../engine/photoDate';
import { PinnedStrip } from '../ui/PinnedStrip';
import { Button, ChoiceChips, SegmentedControl, ToolButton } from '../ui/primitives';

export type PanelVariant = 'mobile' | 'desktop';

interface ToolPanelProps {
  tools: ToolItem[];
  variant: PanelVariant;
  /** Leading "back" button shown at the top level (e.g. "Looks"). */
  exit?: { label: string; onExit: () => void };
  /** Extra items appended at the top level (e.g. "Redefinir"). */
  trailing?: ToolItem[];
  emptyHint?: string;
  /** Changing this resets the selected tool (e.g. a different layer). */
  scopeKey?: string;
}

/**
 * Renders a tool list.
 * Mobile: fixed-height panel = active control (ruler / switch / choices) on top + ONE strip of
 * icon+word tools. Opening a tool with sub-parameters replaces the strip (never two strips).
 * Desktop: the same tools as a vertical list of labelled controls.
 */
export function ToolPanel({ tools, variant, exit, trailing = [], emptyHint, scopeKey }: ToolPanelProps) {
  const commitSnapshot = useEditorStore((s) => s.commitSnapshot);
  const beginGesture = useEditorStore((s) => s.beginGesture);
  const endGesture = useEditorStore((s) => s.endGesture);
  const setMaskEditingActive = useEditorStore((s) => s.setMaskEditingActive);
  const editorTab = useEditorStore((s) => s.editorTab);
  const [parentId, setParentId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const parent = parentId ? tools.find((t) => t.id === parentId) ?? null : null;
  const level: ToolItem[] = parent ? [parent, ...(parent.children ?? [])] : [...tools, ...trailing];
  const selectable = level.filter((t) => t.kind !== 'action');
  const selected =
    selectable.find((t) => t.id === selectedId) ?? selectable.find((t) => t.kind === 'range') ?? selectable[0] ?? null;

  const maskTool = tools.find((t) => t.id === 'layer.mask');
  const maskChildrenCount = maskTool?.children?.length ?? 0;
  const prevScopeRef = useRef(scopeKey);
  const prevMaskChildrenRef = useRef(maskChildrenCount);

  useEffect(() => {
    if (prevScopeRef.current !== scopeKey) {
      prevScopeRef.current = scopeKey;
      prevMaskChildrenRef.current = maskChildrenCount;
      setParentId(null);
      setSelectedId(null);
      return;
    }

    const prevCount = prevMaskChildrenRef.current;
    prevMaskChildrenRef.current = maskChildrenCount;

    if (variant !== 'mobile') return;
    if (prevCount === 0 && maskChildrenCount > 0 && !parentId && selected?.id === 'layer.mask') {
      setParentId('layer.mask');
      setSelectedId('layer.mask');
    } else if (parentId === 'layer.mask' && maskChildrenCount === 0) {
      setParentId(null);
      setSelectedId('layer.mask');
    }
  }, [scopeKey, maskChildrenCount, variant, parentId, selected?.id]);

  // Sync mask guide visibility: show mask overlay only when actively editing mask (UX-17).
  useEffect(() => {
    if (variant !== 'mobile') return;
    const isMaskTool =
      selected?.id === 'layer.mask' ||
      parentId === 'layer.mask' ||
      (selected?.id?.startsWith('layer.mask.') ?? false);
    setMaskEditingActive(editorTab === 'layers' && isMaskTool && maskChildrenCount > 0);
  }, [variant, editorTab, selected?.id, parentId, maskChildrenCount, setMaskEditingActive]);

  useEffect(() => () => setMaskEditingActive(false), [setMaskEditingActive]);

  // Actions record their own history.
  const discrete = (tool: ToolItem, v?: ToolValue) => {
    if (tool.kind !== 'action') {
      commitSnapshot();
    }
    if (editorTab === 'layers') {
      if (tool.id.startsWith('layer.mask')) {
        setMaskEditingActive(v !== 'none');
      } else {
        setMaskEditingActive(false);
      }
    }
    tool.apply(v);
  };

  if (variant === 'desktop') {
    return (
      <DesktopToolList
        tools={tools}
        trailing={trailing}
        emptyHint={emptyHint}
        onDiscrete={discrete}
        onStart={beginGesture}
        onEnd={endGesture}
        onInteractTool={(toolId) => {
          if (editorTab === 'layers') {
            setMaskEditingActive(toolId.startsWith('layer.mask') && maskChildrenCount > 0);
          }
        }}
      />
    );
  }

  const onTool = (tool: ToolItem) => {
    if (tool.kind === 'action') {
      discrete(tool);
      return;
    }
    const hasKids = Boolean(tool.children && tool.children.length > 0);
    if (!parent && hasKids) {
      // UX-10: mask opens sub-controls immediately; UX-15: 1st tap selects, 2nd tap opens sub-controls
      if (tool.id === 'layer.mask' || selected?.id === tool.id) {
        setParentId(tool.id);
        setSelectedId(tool.id);
        return;
      }
      setSelectedId(tool.id);
      return;
    }
    if (tool.kind === 'toggle') {
      if (selected?.id === tool.id) {
        discrete(tool, !tool.checked);
        return;
      }
    }
    setSelectedId(tool.id);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-[100px] shrink-0 items-center">
        {selected ? (
          <ActiveControl
            key={selected.id}
            tool={selected}
            inSub={Boolean(parent)}
            onOpenSub={() => selected.children?.length && (setParentId(selected.id), setSelectedId(selected.id))}
            onDiscrete={discrete}
            onStart={beginGesture}
            onEnd={endGesture}
          />
        ) : (
          <p className="w-full px-4 text-center text-[13px] text-[var(--ink-3)]">{emptyHint}</p>
        )}
      </div>
      <PinnedStrip
        lead={
          parent ? (
            <ToolButton icon={ChevronLeft} label="Voltar" onClick={() => { setParentId(null); setSelectedId(parent.id); }} />
          ) : (
            exit && <ToolButton icon={ChevronLeft} label={exit.label} onClick={exit.onExit} />
          )
        }
      >
        {level.map((t) => (
          <ToolButton
            key={t.id}
            icon={t.icon}
            label={t.label}
            selected={t.kind !== 'action' && selected?.id === t.id}
            dirty={t.dirty}
            danger={t.danger}
            hasChildren={!parent && Boolean(t.children && t.children.length > 0)}
            onClick={() => onTool(t)}
          />
        ))}
      </PinnedStrip>
    </div>
  );
}

function ActiveControl({
  tool,
  inSub,
  onOpenSub,
  onDiscrete,
  onStart,
  onEnd,
}: {
  tool: ToolItem;
  inSub: boolean;
  onOpenSub: () => void;
  onDiscrete: (t: ToolItem, v?: ToolValue) => void;
  onStart: () => void;
  onEnd: () => void;
}) {
  const showOptionsBtn = !inSub && Boolean(tool.children && tool.children.length > 0);
  if (tool.kind === 'range') {
    return (
      <div className="relative w-full">
        <TickDial
          label={tool.label}
          value={tool.value ?? 0}
          min={tool.min ?? 0}
          max={tool.max ?? 1}
          step={tool.step ?? 0.01}
          unit={tool.unit ?? ''}
          defaultValue={tool.defaultValue}
          dragWidthPx={tool.rulerLength}
          onStartDrag={onStart}
          onEndDrag={onEnd}
          onChange={(v) => tool.apply(v)}
          headerAction={
            showOptionsBtn && (
              <button
                type="button"
                onClick={onOpenSub}
                aria-label={`Mais opções de ${tool.label}`}
                className="flex h-11 shrink-0 items-center"
              >
                <span className="flex h-7 items-center gap-1 rounded-full bg-[var(--surface-2)] px-2.5 text-xs font-semibold text-[var(--ink-2)] active:scale-[0.96] active:bg-[var(--surface-3)]">
                  <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  Opções
                </span>
              </button>
            )
          }
        />
      </div>
    );
  }
  if (tool.kind === 'toggle') {
    return (
      <div className="w-full px-4">
        <ToggleRow
          label={tool.label}
          description={tool.checked ? 'Ligado' : 'Desligado'}
          checked={Boolean(tool.checked)}
          onChange={(v) => onDiscrete(tool, v)}
        />
      </div>
    );
  }
  if (tool.kind === 'curve') {
    return (
      <CurveEditor
        variant="mobile"
        toneCurve={tool.toneCurve}
        onChangeChannel={(ch, pts) => tool.onChangeCurve?.(ch, pts)}
        onReset={() => tool.onResetCurve?.()}
        onStartDrag={onStart}
        onEndDrag={onEnd}
      />
    );
  }
  if (tool.kind === 'choice' && tool.options) {
    return (
      <div className="flex w-full flex-col gap-2">
        <span className="px-4 text-sm font-semibold text-[var(--ink-1)]">{tool.label}</span>
        <ChoiceChips label={tool.label} value={tool.selected ?? ''} options={tool.options} onChange={(v) => onDiscrete(tool, v)} />
      </div>
    );
  }
  if (tool.kind === 'color') {
    return (
      <div className="w-full px-4">
        <ColorRow label={tool.label} value={tool.color ?? '#ffffff'} onStartEdit={onStart} onChange={(hex) => tool.apply(hex)} />
      </div>
    );
  }
  if (tool.kind === 'date') {
    return (
      <div className="w-full px-4">
        <DateRow tool={tool} onStart={onStart} onEnd={onEnd} onDiscrete={onDiscrete} />
      </div>
    );
  }
  return null;
}

/**
 * Native date picker (the phone's own calendar) + a shortcut back to the day the photo was taken.
 * iOS fires onChange while the wheel turns: one undo step per opening of the picker.
 */
function DateRow({
  tool,
  onStart,
  onEnd,
  onDiscrete,
}: {
  tool: ToolItem;
  onStart: () => void;
  onEnd: () => void;
  onDiscrete: (t: ToolItem, v?: ToolValue) => void;
}) {
  const photoDate = useEditorStore((s) => s.photoDate);
  const started = useRef(false);
  const value = tool.date ?? '';
  const photoIso = photoDate
    ? (() => {
        const p = photoDateToParams(photoDate);
        return paramsToIsoDate(p.year, p.month, p.day);
      })()
    : null;
  const finish = () => {
    if (started.current) onEnd();
    started.current = false;
  };
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-semibold text-[var(--ink-1)]">{tool.label}</span>
      <div className="flex items-center gap-2">
        <label className="relative flex h-11 min-w-0 flex-1 items-center rounded-[var(--radius-control)] bg-[var(--surface-2)] pl-3 pr-2 text-[var(--ink-1)] focus-within:ring-2 focus-within:ring-[var(--accent)]">
          <CalendarDays className="mr-2 h-[18px] w-[18px] shrink-0 text-[var(--ink-2)]" strokeWidth={1.75} aria-hidden="true" />
          <input
            type="date"
            aria-label={tool.label}
            value={value}
            min="1970-01-01"
            max="2069-12-31"
            onBlur={finish}
            onChange={(e) => {
              if (!e.target.value) return; // iOS "Limpar": keep the current date
              if (!started.current) {
                started.current = true;
                onStart();
              }
              tool.apply(e.target.value);
            }}
            className="h-full min-w-0 flex-1 bg-transparent text-[16px] font-semibold [color-scheme:dark] outline-none lg:text-[14px]"
          />
        </label>
        {photoIso && photoIso !== value && (
          <Button size="sm" onClick={() => onDiscrete(tool, photoIso)}>
            Data da foto
          </Button>
        )}
      </div>
    </div>
  );
}

function DesktopToolList({
  tools,
  trailing,
  emptyHint,
  onDiscrete,
  onStart,
  onEnd,
  onInteractTool,
}: {
  tools: ToolItem[];
  trailing: ToolItem[];
  emptyHint?: string;
  onDiscrete: (t: ToolItem, v?: ToolValue) => void;
  onStart: () => void;
  onEnd: () => void;
  onInteractTool: (toolId: string) => void;
}) {
  const all = [...tools, ...trailing];
  const actions = all.filter((t) => t.kind === 'action');
  const controls = all.filter((t) => t.kind !== 'action');
  if (all.length === 0) return <p className="py-6 text-center text-[13px] text-[var(--ink-3)]">{emptyHint}</p>;

  const renderOne = (t: ToolItem) => {
    if (t.kind === 'range') {
      return (
        <SliderRow
          key={t.id}
          label={t.label}
          value={t.value ?? 0}
          min={t.min ?? 0}
          max={t.max ?? 1}
          step={t.step}
          unit={t.unit}
          defaultValue={t.defaultValue}
          onStartDrag={() => {
            onInteractTool(t.id);
            onStart();
          }}
          onEndDrag={onEnd}
          onChange={(v) => t.apply(v)}
        />
      );
    }
    if (t.kind === 'curve') {
      return (
        <CurveEditor
          key={t.id}
          variant="desktop"
          toneCurve={t.toneCurve}
          onChangeChannel={(ch, pts) => t.onChangeCurve?.(ch, pts)}
          onReset={() => t.onResetCurve?.()}
          onStartDrag={onStart}
          onEndDrag={onEnd}
        />
      );
    }
    if (t.kind === 'toggle') {
      return <ToggleRow key={t.id} label={t.label} checked={Boolean(t.checked)} onChange={(v) => onDiscrete(t, v)} />;
    }
    if (t.kind === 'choice' && t.options) {
      if (t.options.some((o) => Boolean(o.color))) {
        return (
          <div key={t.id} className="space-y-1.5">
            <span className="block text-[13px] font-medium text-[var(--ink-2)]">{t.label}</span>
            <ChoiceChips
              label={t.label}
              value={t.selected ?? ''}
              options={t.options}
              onChange={(v) => onDiscrete(t, v)}
              size="sm"
              wrap
              className=""
            />
          </div>
        );
      }
      if (t.options.length <= 4) {
        return (
          <div key={t.id} className="space-y-1.5">
            <span className="block text-[13px] font-medium text-[var(--ink-2)]">{t.label}</span>
            <SegmentedControl label={t.label} value={t.selected ?? ''} options={t.options} onChange={(v) => onDiscrete(t, v)} />
          </div>
        );
      }
      return <SelectRow key={t.id} label={t.label} value={t.selected ?? ''} options={t.options} onChange={(v) => onDiscrete(t, v)} />;
    }
    if (t.kind === 'date') {
      return <DateRow key={t.id} tool={t} onStart={onStart} onEnd={onEnd} onDiscrete={onDiscrete} />;
    }
    if (t.kind === 'color') {
      return <ColorRow key={t.id} label={t.label} value={t.color ?? '#ffffff'} onStartEdit={onStart} onChange={(hex) => t.apply(hex)} />;
    }
    if (t.kind === 'action') {
      return (
        <button
          key={t.id}
          type="button"
          onClick={() => onDiscrete(t)}
          className={`inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] px-3 text-xs font-semibold ${
            t.danger ? 'bg-[var(--danger-soft)] text-[var(--danger-tone)]' : 'bg-[var(--surface-2)] text-[var(--ink-2)] hover:text-[var(--ink-1)]'
          }`}
        >
          <t.icon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          {t.label}
        </button>
      );
    }
    return null;
  };

  return (
    <div className="space-y-4">
      {controls.map((t) => {
        const showChildren =
          t.children && t.children.length > 0 && (t.kind === 'range' ? (t.value ?? 0) > 0 : true);
        return (
          <div key={t.id} className="space-y-3">
            {renderOne(t)}
            {showChildren && (
              <div className="space-y-3 border-l border-[var(--border-subtle)] pl-3">{t.children!.map(renderOne)}</div>
            )}
          </div>
        );
      })}
      {actions.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1">
          {actions.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => onDiscrete(a)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] px-3 text-[13px] font-semibold ${
                a.danger ? 'bg-[var(--danger-soft)] text-[var(--danger-tone)]' : 'bg-[var(--surface-3)] text-[var(--ink-1)]'
              }`}
            >
              <a.icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
