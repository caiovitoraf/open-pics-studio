import { StudioDialog } from '../StudioDialog';

interface ShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

const TOUCH_GESTURES = [
  { key: 'Segurar na foto', desc: 'Ver a foto original' },
  { key: 'Pinça com 2 dedos', desc: 'Aproximar ou afastar' },
  { key: 'Dois toques na foto', desc: 'Alternar entre tela cheia e zoom' },
  { key: 'Arrastar a foto em Cortar', desc: 'Escolher o enquadramento' },
  { key: 'Dois toques na régua', desc: 'Voltar o valor ao padrão' },
];

const KEYBOARD_SHORTCUTS = [
  { key: 'Espaço (segurar)', desc: 'Ver a foto original' },
  { key: '1 a 5', desc: 'Looks, Ajustar, Textura, Cortar, Camadas' },
  { key: '\\', desc: 'Antes e depois lado a lado' },
  { key: 'H', desc: 'Mostrar ou esconder o histograma' },
  { key: 'Ctrl/⌘ + Z', desc: 'Desfazer' },
  { key: 'Ctrl/⌘ + Shift + Z', desc: 'Refazer' },
  { key: 'Ctrl/⌘ + V', desc: 'Colar uma imagem' },
  { key: '?', desc: 'Abrir esta lista' },
];

export function ShortcutsDialog({ open, onClose }: ShortcutsDialogProps) {
  return (
    <StudioDialog open={open} onClose={onClose} title="Gestos e atalhos">
      <div className="space-y-5">
        <Section title="No celular" rows={TOUCH_GESTURES} />
        <Section title="No teclado" rows={KEYBOARD_SHORTCUTS} kbd />
      </div>
    </StudioDialog>
  );
}

function Section({ title, rows, kbd }: { title: string; rows: { key: string; desc: string }[]; kbd?: boolean }) {
  return (
    <section className="space-y-2">
      <h3 className="text-[13px] font-semibold text-[var(--ink-2)]">{title}</h3>
      <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-card)] bg-[var(--surface-2)]">
        {rows.map((r) => (
          <div key={r.key} className="flex min-h-[44px] items-center justify-between gap-3 px-3.5 py-2 text-[13px]">
            {kbd ? (
              <kbd className="shrink-0 rounded-[8px] bg-[var(--surface-3)] px-2.5 py-1 text-xs font-medium text-[var(--ink-1)]">{r.key}</kbd>
            ) : (
              <span className="font-medium text-[var(--ink-1)]">{r.key}</span>
            )}
            <span className="text-right text-[var(--ink-2)]">{r.desc}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
