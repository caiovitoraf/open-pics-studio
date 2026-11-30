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
import { Button, IconButton, SegmentedControl } from '../ui/primitives';
import { toast } from '../ui/toast';
import { StudioDialog } from './StudioDialog';

interface PresetModalProps {
  onToast: (msg: string) => void;
}

type PresetCollection = 'custom' | 'builtin';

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
  const restoreCustomPreset = useEditorStore((s) => s.restoreCustomPreset);
  const importPresetsJson = useEditorStore((s) => s.importPresetsJson);

  const [nameInput, setNameInput] = useState('');
  const [collection, setCollection] = useState<PresetCollection>('custom');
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
    setCollection('custom');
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
      if (count > 0) setCollection('custom');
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
      <div className="space-y-4">
        {/* Save Current Recipe (16px input on mobile to block iOS auto-zoom) */}
        <form onSubmit={handleSave} className="flex gap-2">
          <input
            type="text"
            aria-label="Nome da receita para salvar"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Nome da receita (ex: Noite 800T)"
            className="min-h-[44px] flex-1 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-2)] px-3.5 text-base text-[var(--ink-1)] placeholder:text-[var(--ink-3)] sm:text-sm"
          />
          <Button type="submit" variant="primary" icon={BookmarkPlus} disabled={!nameInput.trim()}>
            Salvar
          </Button>
        </form>

        {/* PC <-> Mobile Sync Card */}
        <section className="space-y-3 rounded-[var(--radius-card)] bg-[var(--surface-2)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-[var(--ink-1)]">Sincronizar por link ou QR</div>
              <p className="text-xs text-[var(--ink-3)]">
                Abre esta edição em outro aparelho.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon={copied ? Check : Copy}
                onClick={handleCopyShareLink}
              >
                {copied ? 'Copiado' : 'Link'}
              </Button>
              <Button
                variant={showQr ? 'primary' : 'secondary'}
                size="sm"
                icon={QrCode}
                aria-pressed={showQr}
                onClick={() => setShowQr((s) => !s)}
              >
                QR Code
              </Button>
            </div>
          </div>

          {hasLocalLut && (
            <p className="rounded-[var(--radius-control)] bg-[var(--warning-soft)] px-3 py-2 text-xs text-[var(--warning-tone)]">
              Esta edição usa LUT importada, que fica só neste aparelho e não vai junto no link.
            </p>
          )}

          {showQr && (
            <div className="flex flex-col items-center gap-2 rounded-[var(--radius-card)] bg-[var(--surface-0)] p-4">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="QR Code para abrir esta receita em outro dispositivo"
                  className="h-52 w-52 rounded-[var(--radius-card)] bg-[var(--ink-1)] p-2"
                />
              ) : qrError ? (
                <p className="text-center text-xs text-[var(--danger-tone)]">
                  Receita grande demais para QR Code — use o botão Link acima.
                </p>
              ) : (
                <p className="text-xs text-[var(--ink-3)]">Gerando QR Code…</p>
              )}
              <p className="text-center text-xs text-[var(--ink-3)]">
                Escaneie com a câmera do celular para carregar a receita na hora.
              </p>
            </div>
          )}
        </section>

        {/* Collection switcher */}
        <SegmentedControl
          label="Coleção de receitas"
          value={collection}
          options={[
            { value: 'custom', label: `Suas (${customPresets.length})` },
            { value: 'builtin', label: `Prontas (${BUILTIN_PRESETS.length})` },
          ]}
          onChange={setCollection}
        />

        {collection === 'custom' ? (
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[13px] font-medium text-[var(--ink-2)]">
                Arquivo de receitas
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
                <Button
                  variant="secondary"
                  size="sm"
                  icon={Upload}
                  onClick={() => importRef.current?.click()}
                >
                  Importar
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={Download}
                  disabled={customPresets.length === 0}
                  onClick={handleExportJson}
                >
                  Exportar
                </Button>
              </div>
            </div>

            {customPresets.length === 0 ? (
              <div className="rounded-[var(--radius-card)] bg-[var(--surface-2)] px-4 py-5 text-center text-xs text-[var(--ink-3)]">
                Nenhuma receita salva ainda. Digite um nome acima para guardar sua edição atual.
              </div>
            ) : (
              <div className="space-y-2">
                {customPresets.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-card)] bg-[var(--surface-2)] p-1.5 pl-3.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        applyRecipe(p.recipe);
                        handleClose();
                        onToast(`Receita "${p.name}" aplicada.`);
                      }}
                      className="min-h-[44px] min-w-0 flex-1 py-1 text-left"
                    >
                      <div className="truncate text-[13px] font-semibold text-[var(--ink-1)]">{p.name}</div>
                      <div className="truncate text-xs text-[var(--ink-3)]">{p.tag}</div>
                    </button>
                    <IconButton
                      icon={Trash2}
                      label={`Apagar receita ${p.name}`}
                      onClick={() => {
                        const deleted = p;
                        deleteCustomPreset(p.id);
                        toast(`Receita "${deleted.name}" apagada.`, {
                          label: 'Desfazer',
                          run: () => restoreCustomPreset(deleted),
                        });
                      }}
                      className="text-[var(--ink-2)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger-tone)]"
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : (
          <section className="space-y-2.5">
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} aria-hidden="true" />
              <h3 className="text-[13px] font-medium text-[var(--ink-2)]">
                Receitas prontas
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
                  className="flex min-h-[52px] flex-col items-start justify-center rounded-[var(--radius-card)] bg-[var(--surface-2)] px-3.5 py-2.5 text-left transition-[background-color,transform] duration-[var(--dur-fast,160ms)] hover:bg-[var(--surface-3)] active:duration-[var(--dur-press,100ms)] active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100"
                >
                  <span className="text-[13px] font-semibold text-[var(--ink-1)]">{p.name}</span>
                  <span className="mt-0.5 text-xs text-[var(--ink-3)]">{p.tag}</span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </StudioDialog>
  );
}

export default PresetModal;
