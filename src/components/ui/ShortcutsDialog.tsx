import { StudioDialog } from '../StudioDialog';

interface ShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

const TOUCH_GESTURES = [
  { key: 'Segurar na foto', desc: 'Visualizar foto original (Antes / RAW)' },
  { key: 'Pinça (2 dedos)', desc: 'Aproximar ou afastar zoom com precisão' },
  { key: 'Duplo toque na foto', desc: 'Alternar entre 100% e zoom 2.2×' },
  { key: 'Arrastar foto (Corte)', desc: 'Reposicionar enquadramento (Pan) direto na foto' },
  { key: 'Duplo toque no Dial', desc: 'Resetar o parâmetro para o valor padrão' },
];

const KEYBOARD_SHORTCUTS = [
  { key: 'Espaço (segurar)', desc: 'Comparar com a foto original' },
  { key: '\\', desc: 'Ativar/desativar cortina Antes/Depois (Split)' },
  { key: 'H', desc: 'Mostrar/ocultar histograma RGB' },
  { key: 'Ctrl / ⌘ + Z', desc: 'Desfazer última alteração' },
  { key: 'Ctrl / ⌘ + Shift + Z', desc: 'Refazer alteração' },
  { key: 'Ctrl / ⌘ + V', desc: 'Colar imagem da área de transferência' },
];

export function ShortcutsDialog({ open, onClose }: ShortcutsDialogProps) {
  return (
    <StudioDialog
      open={open}
      onClose={onClose}
      title="Gestos e Atalhos"
      subtitle="Edite mais rápido no celular com uma mão ou no teclado"
    >
      <div className="space-y-5">
        <section className="space-y-2">
          <h3 className="text-xs font-bold tracking-wider text-[var(--ink-3)] uppercase">
            Toque &amp; Celular
          </h3>
          <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)]">
            {TOUCH_GESTURES.map((g) => (
              <div key={g.key} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                <span className="font-semibold text-[var(--ink-1)]">{g.key}</span>
                <span className="text-right text-[var(--ink-2)]">{g.desc}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="text-xs font-bold tracking-wider text-[var(--ink-3)] uppercase">
            Teclado (Desktop)
          </h3>
          <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)]">
            {KEYBOARD_SHORTCUTS.map((s) => (
              <div key={s.key} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                <kbd className="font-mono-num rounded-full border border-[var(--border-strong)] bg-[var(--surface-1)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent)]">
                  {s.key}
                </kbd>
                <span className="text-right text-[var(--ink-2)]">{s.desc}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </StudioDialog>
  );
}
