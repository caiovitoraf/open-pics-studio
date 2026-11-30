import {
  Activity,
  BarChart3,
  Bookmark,
  ClipboardPaste,
  Copy,
  Dices,
  Download,
  Eraser,
  Eye,
  FileUp,
  HelpCircle,
  ImagePlus,
  MoreHorizontal,
  Redo2,
  RotateCcw,
  SplitSquareHorizontal,
  SplitSquareVertical,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { StudioDialog } from '../components/StudioDialog';
import { BrandMark } from '../components/ui/BrandMark';
import { formatDiagnosticReport } from '../engine/iosDiagnostics';
import { hasActivePost, hasNonDefaultCrop, hasNonDefaultPre, useEditorStore } from '../store/useEditorStore';
import { Button, IconButton } from '../ui/primitives';
import { toast, useToast } from '../ui/toast';

interface TopBarProps {
  onOpenPhoto: () => void;
  onOpenMenu: () => void;
  onExport: () => void;
  hasImage: boolean;
}

/** One row: Abrir · Desfazer · Refazer · Comparar (segurar) · ⋯ · Exportar. */
export function TopBar({ onOpenPhoto, onOpenMenu, onExport, hasImage }: TopBarProps) {
  const { canUndo, canRedo, undo, redo, comparing, setComparingHold, randomizeCreative, resetAll, hasEdits } = useEditorStore(
    useShallow((s) => ({
      randomizeCreative: s.randomizeCreative,
      resetAll: s.resetAll,
      hasEdits:
        s.recipe.layers.length > 0 ||
        hasNonDefaultPre(s.recipe.pre) ||
        hasActivePost(s.recipe.post) ||
        hasNonDefaultCrop(s.recipe.crop),
      canUndo: s.past.length > 0,
      canRedo: s.future.length > 0,
      undo: s.undo,
      redo: s.redo,
      comparing: s.isComparingHold,
      setComparingHold: s.setComparingHold,
    }))
  );

  return (
    <header className="pt-safe px-safe relative z-30 shrink-0 border-b border-[var(--border-subtle)] bg-[var(--surface-0)]">
      <div className="flex h-14 items-center gap-0 px-1 sm:gap-1 sm:px-3">
        <div className="mr-1 hidden items-center gap-2 pr-2 sm:flex">
          <BrandMark size={22} />
          <span className="text-sm font-semibold text-[var(--ink-1)]">OpenPics</span>
        </div>
        <IconButton
          icon={ImagePlus}
          label="Abrir foto"
          onClick={onOpenPhoto}
          className="transition-[background-color,color,transform] duration-[var(--dur-fast,160ms)] [transition-timing-function:var(--ease-out,cubic-bezier(0.22,1,0.36,1))] active:duration-[var(--dur-press,100ms)] active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100"
        />
        <IconButton
          icon={Undo2}
          label="Desfazer (Ctrl+Z)"
          disabled={!canUndo}
          onClick={undo}
          className="transition-[background-color,color,transform] duration-[var(--dur-fast,160ms)] [transition-timing-function:var(--ease-out,cubic-bezier(0.22,1,0.36,1))] active:duration-[var(--dur-press,100ms)] active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100"
        />
        <IconButton
          icon={Redo2}
          label="Refazer (Ctrl+Shift+Z)"
          disabled={!canRedo}
          onClick={redo}
          className="transition-[background-color,color,transform] duration-[var(--dur-fast,160ms)] [transition-timing-function:var(--ease-out,cubic-bezier(0.22,1,0.36,1))] active:duration-[var(--dur-press,100ms)] active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100"
        />
        <IconButton
          icon={Eye}
          label="Segure para ver o original"
          active={comparing}
          aria-pressed={comparing}
          disabled={!hasImage}
          className="touch-none select-none transition-[background-color,color,transform] duration-[var(--dur-fast,160ms)] [transition-timing-function:var(--ease-out,cubic-bezier(0.22,1,0.36,1))] active:duration-[var(--dur-press,100ms)] active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100"
          onPointerDown={(e) => {
            if (!hasImage) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            setComparingHold(true);
          }}
          onPointerUp={() => setComparingHold(false)}
          onPointerCancel={() => setComparingHold(false)}
          onLostPointerCapture={() => setComparingHold(false)}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (!hasImage) return;
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              setComparingHold(true);
            }
          }}
          onKeyUp={() => setComparingHold(false)}
          onBlur={() => setComparingHold(false)}
        />
        <div className="flex-1" />
        <IconButton
          icon={Dices}
          label="Explorar: combinação aleatória"
          disabled={!hasImage}
          className="transition-[background-color,color,transform] duration-[var(--dur-fast,160ms)] [transition-timing-function:var(--ease-out,cubic-bezier(0.22,1,0.36,1))] active:duration-[var(--dur-press,100ms)] active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100"
          onClick={() => {
            randomizeCreative();
            toast('Combinação aleatória aplicada.', { label: 'Desfazer', run: undo });
          }}
        />
        <IconButton
          icon={Eraser}
          label="Limpar tudo"
          disabled={!hasEdits}
          className="max-sm:hidden transition-[background-color,color,transform] duration-[var(--dur-fast,160ms)] [transition-timing-function:var(--ease-out,cubic-bezier(0.22,1,0.36,1))] active:duration-[var(--dur-press,100ms)] active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100"
          onClick={() => {
            resetAll();
            toast('Todas as edições foram tiradas.', { label: 'Desfazer', run: undo });
          }}
        />
        <IconButton
          icon={MoreHorizontal}
          label="Mais opções"
          onClick={onOpenMenu}
          className="transition-[background-color,color,transform] duration-[var(--dur-fast,160ms)] [transition-timing-function:var(--ease-out,cubic-bezier(0.22,1,0.36,1))] active:duration-[var(--dur-press,100ms)] active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100"
        />
        <Button
          variant="primary"
          size="sm"
          className="ml-1 h-10 px-3 transition-[filter,background-color,transform] duration-[var(--dur-fast,160ms)] [transition-timing-function:var(--ease-out,cubic-bezier(0.22,1,0.36,1))] active:duration-[var(--dur-press,100ms)] active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100 max-[359px]:w-10 max-[359px]:px-0 sm:px-4"
          disabled={!hasImage}
          onClick={onExport}
        >
          {/* Very narrow phones: icon only, label kept for screen readers. */}
          <Download className="hidden h-[18px] w-[18px] max-[359px]:block" strokeWidth={1.75} aria-hidden="true" />
          <span className="max-[359px]:sr-only">Exportar</span>
        </Button>
      </div>
    </header>
  );
}

interface AppMenuProps {
  open: boolean;
  onClose: () => void;
  onOpenRecipes: () => void;
  onImportLut: () => void;
  onShowShortcuts: () => void;
  hasImage: boolean;
}

/** "⋯" sheet: secondary actions, in plain words. */
export function AppMenu({ open, onClose, onOpenRecipes, onImportLut, onShowShortcuts, hasImage }: AppMenuProps) {
  const s = useEditorStore(
    useShallow((st) => ({
      split: st.splitCompareEnabled,
      axis: st.splitAxis,
      histogram: st.showHistogram,
      copiedRecipe: st.copiedRecipe,
      snapshotA: st.snapshotA,
      snapshotB: st.snapshotB,
      activeSnapshot: st.activeSnapshot,
      toggleSplitCompare: st.toggleSplitCompare,
      toggleSplitAxis: st.toggleSplitAxis,
      toggleHistogram: st.toggleHistogram,
      copyRecipe: st.copyRecipe,
      pasteRecipe: st.pasteRecipe,
      saveSnapshot: st.saveSnapshot,
      loadSnapshot: st.loadSnapshot,
      randomizeCreative: st.randomizeCreative,
      resetAll: st.resetAll,
      undo: st.undo,
    }))
  );
  const run = (fn: () => void) => () => {
    onClose();
    fn();
  };

  const copyDiagnosticReport = async () => {
    onClose();
    const report = formatDiagnosticReport();
    try {
      await navigator.clipboard.writeText(report);
      toast('Relatório de diagnóstico copiado.');
    } catch {
      toast('Não foi possível copiar o diagnóstico.');
    }
  };

  return (
    <StudioDialog open={open} onClose={onClose} title="Mais opções">
      <div className="space-y-4 pb-2">
        <MenuGroup>
          <MenuItem icon={Bookmark} label="Receitas e sincronização" hint="Salvar, compartilhar por link ou QR" onClick={run(onOpenRecipes)} />
          <MenuItem
            icon={Copy}
            label="Copiar edição"
            hint="Guarda looks e ajustes para aplicar em outra foto"
            disabled={!hasImage}
            onClick={run(() => {
              s.copyRecipe();
              toast('Edição copiada.');
            })}
          />
          <MenuItem
            icon={ClipboardPaste}
            label="Colar edição"
            hint="Mantém o corte atual da foto"
            disabled={!hasImage || !s.copiedRecipe}
            onClick={run(() => {
              if (s.pasteRecipe()) {
                toast('Edição colada.', { label: 'Desfazer', run: s.undo });
              }
            })}
          />
          <MenuItem
            icon={Dices}
            label="Explorar"
            hint="Uma combinação aleatória de looks"
            disabled={!hasImage}
            onClick={run(() => {
              s.randomizeCreative();
              toast('Combinação aleatória aplicada.', { label: 'Desfazer', run: s.undo });
            })}
          />
          <MenuItem icon={FileUp} label="Importar LUT .cube" disabled={!hasImage} onClick={run(onImportLut)} />
        </MenuGroup>

        <MenuGroup>
          <div className="space-y-2 px-4 py-3">
            <span className="block text-xs font-medium text-[var(--ink-3)]">Versões A / B</span>
            <div className="grid grid-cols-2 gap-2">
              {(['A', 'B'] as const).map((slot) => {
                const hasSlot = slot === 'A' ? Boolean(s.snapshotA) : Boolean(s.snapshotB);
                const isActive = s.activeSnapshot === slot;
                return (
                  <div key={slot} className="flex gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={!hasImage}
                      onClick={run(() => {
                        s.saveSnapshot(slot);
                        toast(`Versão ${slot} salva.`);
                      })}
                      className="flex-1 px-2 text-xs"
                    >
                      Salvar {slot}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={!hasImage || !hasSlot}
                      aria-pressed={isActive}
                      onClick={run(() => {
                        if (s.loadSnapshot(slot)) {
                          toast(`Versão ${slot} aplicada.`, { label: 'Desfazer', run: s.undo });
                        }
                      })}
                      className={`flex-1 px-2 text-xs ${
                        isActive ? 'ring-2 ring-[var(--accent)] text-[var(--accent)]' : ''
                      }`}
                    >
                      Usar {slot}
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        </MenuGroup>

        <MenuGroup>
          <MenuSwitch
            icon={SplitSquareHorizontal}
            label="Antes e depois lado a lado"
            checked={s.split}
            disabled={!hasImage}
            onChange={s.toggleSplitCompare}
          />
          {hasImage && s.split && (
            <MenuItem
              icon={s.axis === 0 ? SplitSquareVertical : SplitSquareHorizontal}
              label={s.axis === 0 ? 'Dividir na horizontal' : 'Dividir na vertical'}
              onClick={s.toggleSplitAxis}
            />
          )}
          <MenuSwitch icon={BarChart3} label="Histograma" checked={s.histogram} disabled={!hasImage} onChange={s.toggleHistogram} />
        </MenuGroup>

        <MenuGroup>
          <MenuItem icon={HelpCircle} label="Gestos e atalhos" onClick={run(onShowShortcuts)} />
          <MenuItem icon={Activity} label="Copiar diagnóstico" hint="Dados técnicos locais, sem suas fotos" onClick={copyDiagnosticReport} />
        </MenuGroup>

        <MenuGroup>
          <MenuItem
            icon={RotateCcw}
            label="Restaurar original"
            hint="Tira todas as edições desta foto"
            danger
            disabled={!hasImage}
            onClick={run(() => {
              s.resetAll();
              toast('Foto restaurada ao original.', { label: 'Desfazer', run: s.undo });
            })}
          />
        </MenuGroup>
      </div>
    </StudioDialog>
  );
}

function MenuGroup({ children }: { children: React.ReactNode }) {
  return <div className="overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface-2)]">{children}</div>;
}

function MenuItem({
  icon: Icon,
  label,
  hint,
  danger,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex min-h-[52px] w-full items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-2 text-left last:border-b-0 enabled:hover:bg-[var(--pill-bg)] disabled:cursor-not-allowed disabled:opacity-40"
    >
      <Icon className={`h-5 w-5 shrink-0 ${danger ? 'text-[var(--danger-tone)]' : 'text-[var(--ink-2)]'}`} strokeWidth={1.75} aria-hidden="true" />
      <span className="min-w-0">
        <span className={`block text-[15px] ${danger ? 'text-[var(--danger-tone)]' : 'text-[var(--ink-1)]'}`}>{label}</span>
        {hint && <span className="block text-xs text-[var(--ink-3)]">{hint}</span>}
      </span>
    </button>
  );
}

function MenuSwitch({
  icon: Icon,
  label,
  checked,
  disabled,
  onChange,
}: {
  icon: LucideIcon;
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={onChange}
      className="flex min-h-[52px] w-full items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-2 text-left last:border-b-0 enabled:hover:bg-[var(--pill-bg)] disabled:cursor-not-allowed disabled:opacity-40"
    >
      <Icon className="h-5 w-5 shrink-0 text-[var(--ink-2)]" strokeWidth={1.75} aria-hidden="true" />
      <span className="flex-1 text-[15px] text-[var(--ink-1)]">{label}</span>
      <span
        aria-hidden="true"
        className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${checked ? 'bg-[var(--accent)]' : 'bg-[var(--surface-3)]'}`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-[var(--ink-1)] shadow transition-transform motion-reduce:transition-none ${checked ? 'translate-x-[18px]' : 'translate-x-0.5'}`}
        />
      </span>
    </button>
  );
}

/** Single toast slot. Parent decides placement (above the tool panel on mobile). */
export function ToastHost({ className = '' }: { className?: string }) {
  const { current, dismiss } = useToast();
  return (
    <div role="status" aria-live="polite" aria-atomic="true" className={`pointer-events-none flex justify-center ${className}`}>
      {current && (
        <div
          key={current.id}
          className="pointer-events-auto flex max-w-[92vw] items-center gap-3 rounded-[var(--radius-control)] bg-[var(--surface-3)] py-2 pr-2 pl-4 text-[13px] text-[var(--ink-1)] shadow-xl"
        >
          <span className="line-clamp-2">{current.message}</span>
          {current.action ? (
            <button
              type="button"
              onClick={() => {
                current.action!.run();
                dismiss();
              }}
              className="h-9 shrink-0 rounded-lg px-3 text-[13px] font-semibold text-[var(--accent)] hover:bg-[var(--pill-bg)]"
            >
              {current.action.label}
            </button>
          ) : (
            <span className="w-2" />
          )}
        </div>
      )}
    </div>
  );
}
