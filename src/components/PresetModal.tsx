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
          color: { dark: '#000000', light: '#ffffff' },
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
    saveCustomPreset(nameInput.trim());
    setNameInput('');
    onToast('Receita salva nos seus presets.');
  };

  const handleCopyShareLink = async () => {
    try {
      const url = buildRecipeShareUrl(recipe);
      await navigator.clipboard.writeText(url);
      setCopied(true);
      onToast(
        hasLocalLut
          ? 'Link copiado. (Arquivos .cube locais não são incluídos no link.)'
          : 'Link da receita copiado. Abra no celular ou PC para sincronizar.'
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
    onToast(`${customPresets.length} preset(s) exportado(s) em JSON.`);
  };

  const handleImportJson = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const count = importPresetsJson(text);
      onToast(count > 0 ? `${count} preset(s) importado(s).` : 'Nenhum preset válido encontrado.');
    } catch {
      onToast('Arquivo JSON inválido.');
    }
  };

  return (
    <StudioDialog
      open={open}
      onClose={handleClose}
      title="Presets & Sincronização"
      subtitle="Salve suas receitas ou sincronize PC ↔ Celular via QR Code sem servidor."
    >
      <div className="space-y-4">
        {/* Save Current Recipe */}
        <form onSubmit={handleSave} className="flex gap-1.5">
          <input
            type="text"
            aria-label="Nome da receita para salvar como preset"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Nome da receita (ex: Noite 800T)"
            className="min-h-[44px] flex-1 rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-0)] px-3 text-xs text-[var(--ink-1)] placeholder:text-[var(--ink-3)] lg:min-h-[40px]"
          />
          <button
            type="submit"
            disabled={!nameInput.trim()}
            className="font-mono-num flex min-h-[44px] items-center gap-1.5 rounded-[2px] bg-[var(--accent)] px-3.5 text-[11px] font-bold tracking-wider text-[var(--accent-ink)] uppercase transition hover:brightness-110 disabled:opacity-40 lg:min-h-[40px]"
          >
            <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>SALVAR</span>
          </button>
        </form>

        {/* PC <-> Mobile Sync Block */}
        <div className="border border-[var(--border-strong)] bg-[var(--surface-0)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-[var(--ink-1)]">
                Sincronização Instantânea (PC ↔ Celular)
              </div>
              <div className="text-[11px] text-[var(--ink-2)]">
                QR compacto só com os parâmetros — sua foto nunca sai do aparelho.
              </div>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="font-mono-num flex h-10 items-center gap-1 rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-1)] px-3 text-[10px] font-semibold text-[var(--ink-1)] uppercase hover:border-[var(--ink-2)] lg:h-8 lg:px-2.5"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-[var(--lut-tone)]" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{copied ? 'COPIADO' : 'LINK'}</span>
              </button>
              <button
                type="button"
                aria-expanded={showQr}
                onClick={() => setShowQr((v) => !v)}
                className={`font-mono-num flex h-10 items-center gap-1 rounded-[2px] border px-3 text-[10px] font-semibold uppercase lg:h-8 lg:px-2.5 ${
                  showQr
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-strong)] bg-[var(--surface-1)] text-[var(--ink-1)] hover:border-[var(--ink-2)]'
                }`}
              >
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                <span>QR CODE</span>
              </button>
            </div>
          </div>

          {showQr && (
            <div className="mt-3 flex flex-col items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
              {qrDataUrl ? (
                <>
                  <div className="bg-white p-2">
                    <img
                      src={qrDataUrl}
                      alt="QR Code da receita atual"
                      style={{ imageRendering: 'pixelated' }}
                      className="h-52 w-52"
                    />
                  </div>
                  <span className="text-center text-[11px] text-[var(--ink-2)]">
                    Aponte a câmera do celular para abrir esta receita exata.
                  </span>
                  {hasLocalLut && (
                    <span className="text-center text-[10.5px] text-[var(--accent)]">
                      Aviso: arquivos .cube locais não são enviados no QR Code.
                    </span>
                  )}
                </>
              ) : qrError ? (
                <span className="text-xs text-[var(--danger-tone)]">
                  Receita muito grande para QR — use &quot;LINK&quot; ou &quot;JSON&quot;.
                </span>
              ) : (
                <span className="font-mono-num py-6 text-[11px] text-[var(--ink-3)]">
                  Gerando QR Code…
                </span>
              )}
            </div>
          )}
        </div>

        {/* User Custom Presets */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-mono-num text-[10px] font-semibold tracking-wider text-[var(--ink-3)] uppercase">
              MEUS PRESETS ({customPresets.length})
            </h3>
            <div className="flex gap-1.5">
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
                className="font-mono-num flex h-9 items-center gap-1 rounded-[2px] border border-[var(--border-strong)] px-2.5 text-[10px] text-[var(--ink-2)] uppercase hover:text-[var(--ink-1)] lg:h-7 lg:px-2"
              >
                <Upload className="h-3 w-3" aria-hidden="true" />
                <span>IMPORTAR</span>
              </button>
              <button
                type="button"
                disabled={customPresets.length === 0}
                onClick={handleExportJson}
                className="font-mono-num flex h-9 items-center gap-1 rounded-[2px] border border-[var(--border-strong)] px-2.5 text-[10px] text-[var(--ink-2)] uppercase hover:text-[var(--ink-1)] disabled:opacity-35 lg:h-7 lg:px-2"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                <span>JSON</span>
              </button>
            </div>
          </div>

          {customPresets.length === 0 ? (
            <p className="border border-dashed border-[var(--border-strong)] py-4 text-center text-xs text-[var(--ink-3)]">
              Nenhum preset salvo ainda. Crie um ajuste e salve acima.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {customPresets.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 border border-[var(--border-strong)] bg-[var(--surface-0)] p-2.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      applyRecipe(p.recipe);
                      handleClose();
                      onToast(`Preset "${p.name}" aplicado.`);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-xs font-semibold text-[var(--ink-1)]">{p.name}</div>
                    <div className="font-mono-num text-[10px] text-[var(--accent)]">{p.tag}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteCustomPreset(p.id)}
                    aria-label={`Excluir preset ${p.name}`}
                    className="flex h-10 w-10 items-center justify-center text-[var(--ink-3)] hover:text-[var(--danger-tone)] lg:h-8 lg:w-8"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Built-in Signature Recipes */}
        <div className="space-y-2">
          <h3 className="font-mono-num flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-[var(--ink-3)] uppercase">
            <Sparkles className="h-3 w-3 text-[var(--accent)]" aria-hidden="true" />
            <span>RECEITAS DE FÁBRICA ({BUILTIN_PRESETS.length})</span>
          </h3>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {BUILTIN_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  applyRecipe(p.recipe);
                  handleClose();
                  onToast(`Receita "${p.name}" aplicada.`);
                }}
                className="border border-[var(--border-strong)] bg-[var(--surface-0)] p-2.5 text-left transition hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]"
              >
                <div className="truncate text-xs font-semibold text-[var(--ink-1)]">{p.name}</div>
                <div className="font-mono-num mt-0.5 text-[10px] text-[var(--ink-3)]">{p.tag}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </StudioDialog>
  );
}
export default PresetModal;
