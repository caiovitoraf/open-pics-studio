import {
  BookmarkPlus,
  Check,
  Copy,
  Download,
  QrCode,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { BUILTIN_PRESETS } from '../effects/presets';
import { triggerBlobDownload } from '../engine/downloadHelper';
import { buildRecipeShareUrl } from '../store/recipeCodec';
import { useEditorStore } from '../store/useEditorStore';
import { StudioDialog } from './StudioDialog';

interface PresetModalProps {
  onToast: (msg: string) => void;
}

const MAX_PRESETS_JSON_BYTES = 2 * 1024 * 1024;

export function PresetModal({ onToast }: PresetModalProps) {
  const open = useEditorStore((s) => s.presetModalOpen);
  if (!open) return null;
  return <PresetModalInner onToast={onToast} />;
}

function PresetModalInner({ onToast }: PresetModalProps) {
  const open = useEditorStore((s) => s.presetModalOpen);
  const setOpen = useEditorStore((s) => s.setPresetModalOpen);
  const recipe = useEditorStore((s) => s.recipe);
  const customPresets = useEditorStore((s) => s.customPresets);
  const applyRecipe = useEditorStore((s) => s.applyRecipe);
  const saveCustomPreset = useEditorStore((s) => s.saveCustomPreset);
  const deleteCustomPreset = useEditorStore((s) => s.deleteCustomPreset);
  const importPresetsJson = useEditorStore((s) => s.importPresetsJson);

  const [nameInput, setNameInput] = useState('');
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState(false);
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const hasLocalLut = recipe.layers.some((l) => l.enabled && l.kind === 'lut');

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open || !showQr) return;
    let cancelled = false;
    setQrError(false);
    setQrDataUrl(null);
    const shareUrl = buildRecipeShareUrl(recipe);
    import('qrcode')
      .then(({ default: QRCode }) =>
        QRCode.toDataURL(shareUrl, {
          width: 280,
          margin: 2,
          errorCorrectionLevel: 'L',
          color: { dark: '#07080b', light: '#ffffff' },
        })
      )
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) {
          setQrDataUrl(null);
          setQrError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, showQr, recipe]);

  const handleClose = () => {
    setShowQr(false);
    setOpen(false);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) return;
    const persisted = saveCustomPreset(nameInput.trim());
    setNameInput('');
    onToast(
      persisted
        ? 'Receita salva.'
        : 'Receita salva só nesta sessão: o armazenamento está cheio.'
    );
  };

  const handleCopyShareLink = async () => {
    try {
      const url = buildRecipeShareUrl(recipe);
      await navigator.clipboard.writeText(url);
      setCopied(true);
      onToast(
        hasLocalLut
          ? 'Link copiado. LUTs importadas não vão junto no link.'
          : 'Link copiado. Abra em outro aparelho para usar a mesma edição.'
      );
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast('Não foi possível copiar o link.');
    }
  };

  const handleExportJson = () => {
    if (customPresets.length === 0) return;
    const blob = new Blob([JSON.stringify(customPresets, null, 2)], { type: 'application/json' });
    triggerBlobDownload(blob, 'openpics-presets.json');
    onToast(`${customPresets.length} receita(s) salva(s) em arquivo.`);
  };

  const handleImportJson = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_PRESETS_JSON_BYTES) {
      onToast('Esse arquivo passa de 2 MB.');
      return;
    }
    try {
      const text = await file.text();
      const count = importPresetsJson(text);
      onToast(count > 0 ? `${count} receita(s) importada(s).` : 'Nenhuma receita encontrada nesse arquivo.');
    } catch {
      onToast('Esse arquivo não é de receitas do OpenPics.');
    }
  };

  return (
    <StudioDialog
      open={open}
      onClose={handleClose}
      title="Receitas"
      subtitle="Salve sua edição para usar de novo, ou leve para outro aparelho por link ou QR."
    >
      <div className="space-y-5">
        {/* Save Current Recipe (16px input to block iOS auto-zoom!) */}
        <form onSubmit={handleSave} className="flex gap-2">
          <input
            type="text"
            aria-label="Nome da receita para salvar como preset"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Nome da receita (ex: Noite 800T)"
            className="min-h-[44px] flex-1 rounded-full border border-[var(--border-strong)] bg-[var(--surface-2)] px-4 text-base text-[var(--ink-1)] placeholder:text-[var(--ink-3)] lg:text-xs"
          />
          <button
            type="submit"
            disabled={!nameInput.trim()}
            className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 text-xs font-bold text-[var(--accent-ink)] transition hover:brightness-110 disabled:opacity-40"
          >
            <BookmarkPlus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Salvar</span>
          </button>
        </form>

        {/* PC <-> Mobile Sync Card */}
        <div className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-2)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-[var(--ink-1)]">Sincronizar via Link / QR</div>
              <p className="text-xs text-[var(--ink-3)]">
                Abre exatamente esta receita em outro dispositivo.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="kino-pill flex min-h-[44px] items-center gap-1.5 px-3.5 text-xs font-semibold text-[var(--ink-1)]"
              >
                {copied ? (
                  <Check className="h-4 w-4 text-[var(--status-success)]" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                )}
                <span>{copied ? 'Copiado' : 'Link'}</span>
              </button>
              <button
                type="button"
                aria-pressed={showQr}
                onClick={() => setShowQr((s) => !s)}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition ${
                  showQr
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--pill-bg)] text-[var(--ink-1)]'
                }`}
              >
                <QrCode className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                <span>QR Code</span>
              </button>
            </div>
          </div>

          {showQr && (
            <div className="flex flex-col items-center gap-2 rounded-[var(--radius-card)] bg-[var(--surface-0)] p-4">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="QR Code para abrir esta receita em outro dispositivo"
                  className="h-52 w-52 rounded-[var(--radius-card)] bg-white p-2"
                />
              ) : qrError ? (
                <p className="text-center text-xs text-[var(--danger-tone)]">
                  Receita grande demais para QR Code — use o botão Link acima.
                </p>
              ) : (
                <p className="text-xs text-[var(--ink-3)]">Gerando QR Code…</p>
              )}
              <p className="text-center text-xs text-[var(--ink-3)]">
                Escaneie com a câmera do celular para carregar a receita instantaneamente.
              </p>
            </div>
          )}
        </div>

        {/* Custom Presets */}
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13px] font-medium text-[var(--ink-2)]">
              Suas receitas ({customPresets.length})
            </h3>
            <div className="flex items-center gap-1.5">
              <input
                ref={importRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  handleImportJson(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => importRef.current?.click()}
                className="kino-pill flex min-h-[44px] items-center gap-1.5 px-3.5 text-xs font-semibold text-[var(--ink-1)] lg:min-h-[36px]"
              >
                <Upload className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span>Abrir arquivo</span>
              </button>
              <button
                type="button"
                disabled={customPresets.length === 0}
                onClick={handleExportJson}
                className="kino-pill flex min-h-[44px] items-center gap-1.5 px-3.5 text-xs font-semibold text-[var(--ink-1)] disabled:opacity-35 lg:min-h-[36px]"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span>Salvar arquivo</span>
              </button>
            </div>
          </div>

          {customPresets.length === 0 ? (
            <div className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-2)] px-4 py-4 text-center text-xs text-[var(--ink-3)]">
              Nenhum preset salvo ainda. Digite um nome acima para guardar sua receita atual.
            </div>
          ) : (
            <div className="space-y-2">
              {customPresets.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-2)] p-2 pl-3.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      applyRecipe(p.recipe);
                      handleClose();
                      onToast(`Receita "${p.name}" aplicada.`);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-xs font-bold text-[var(--ink-1)]">{p.name}</div>
                    <div className="font-mono-num text-xs text-[var(--ink-3)]">{p.tag}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      deleteCustomPreset(p.id);
                      onToast(`Receita "${p.name}" apagada.`);
                    }}
                    aria-label={`Excluir preset ${p.name}`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--ink-3)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger-tone)]"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Built-in Recipes */}
        <section className="space-y-2.5">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.5} aria-hidden="true" />
            <h3 className="text-[13px] font-medium text-[var(--ink-2)]">
              Receitas prontas ({BUILTIN_PRESETS.length})
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {BUILTIN_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  applyRecipe(p.recipe);
                  handleClose();
                  onToast(`Receita "${p.name}" aplicada.`);
                }}
                className="flex flex-col items-start rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-2)] p-3 text-left transition hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] active:scale-[0.98]"
              >
                <span className="text-xs font-bold text-[var(--ink-1)]">{p.name}</span>
                <span className="font-mono-num mt-0.5 text-xs text-[var(--ink-3)]">{p.tag}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </StudioDialog>
  );
}

export default PresetModal;
