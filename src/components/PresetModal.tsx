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
import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import { BUILTIN_PRESETS } from '../effects/presets';
import { triggerBlobDownload } from '../engine/ExportPipeline';
import { buildRecipeShareUrl } from '../store/recipeCodec';
import { useEditorStore } from '../store/useEditorStore';
import { StudioDialog } from './StudioDialog';

interface PresetModalProps {
  onToast: (msg: string) => void;
}

export function PresetModal({ onToast }: PresetModalProps) {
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
    const shareUrl = buildRecipeShareUrl(recipe);
    QRCode.toDataURL(shareUrl, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    })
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

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) return;
    saveCustomPreset(nameInput.trim());
    setNameInput('');
    onToast('Receita salva nos seus presets!');
  };

  const handleCopyShareLink = async () => {
    try {
      const url = buildRecipeShareUrl(recipe);
      await navigator.clipboard.writeText(url);
      setCopied(true);
      onToast(
        hasLocalLut
          ? 'Link copiado! (Arquivos .cube locais não são incluídos no link.)'
          : 'Link da receita copiado! Abra no celular ou PC para sincronizar.'
      );
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast('Não foi possível copiar o link.');
    }
  };

  const handleExportJson = () => {
    const payload = customPresets.length > 0 ? customPresets : BUILTIN_PRESETS;
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    triggerBlobDownload(blob, 'openpics-presets.json');
    onToast('Presets exportados em JSON.');
  };

  const handleImportJson = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const count = importPresetsJson(text);
      onToast(count > 0 ? `${count} preset(s) importado(s)!` : 'Nenhum preset válido encontrado.');
    } catch {
      onToast('Arquivo JSON inválido.');
    }
  };

  return (
    <StudioDialog
      open={open}
      onClose={() => setOpen(false)}
      title="Presets & Sincronização"
      subtitle="Salve suas receitas ou sincronize PC ↔ Celular via QR Code sem servidor."
    >
      <div className="space-y-5">
        {/* Save Current Recipe */}
        <form onSubmit={handleSave} className="flex gap-2">
          <input
            type="text"
            aria-label="Nome da receita para salvar como preset"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Nome da receita (ex: Noite 800T)"
            className="flex-1 rounded-xl border border-white/10 bg-[#18181f] px-3 py-2 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-amber-400/60"
          />
          <button
            type="submit"
            disabled={!nameInput.trim()}
            className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-40"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            <span>Salvar</span>
          </button>
        </form>

        {/* PC <-> Mobile Sync Card */}
        <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-white">Sync Instantâneo (PC ↔ Celular)</div>
              <div className="text-[11px] text-zinc-400">
                QR compacto só com os parâmetros — sua foto nunca sai do aparelho.
              </div>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-white/10"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copiado' : 'Copiar Link'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowQr((v) => !v)}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                  showQr
                    ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                    : 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10'
                }`}
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>QR Code</span>
              </button>
            </div>
          </div>

          {showQr && (
            <div className="mt-3 flex flex-col items-center gap-2 border-t border-white/10 pt-3">
              {qrDataUrl ? (
                <>
                  <div className="rounded-xl bg-white p-2 shadow-lg">
                    <img
                      src={qrDataUrl}
                      alt="QR Code da receita atual"
                      className="h-44 w-44"
                    />
                  </div>
                  <span className="text-[11px] text-zinc-400">
                    Aponte a câmera do celular para abrir esta receita exata.
                  </span>
                </>
              ) : qrError ? (
                <span className="text-xs text-red-400">
                  Receita muito grande para QR — use &quot;Copiar Link&quot; ou &quot;JSON&quot;.
                </span>
              ) : null}
            </div>
          )}
        </div>

        {/* User Custom Presets */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold tracking-wide text-zinc-300 uppercase">
              Meus Presets ({customPresets.length})
            </h2>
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
                className="flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-[11px] text-zinc-400 hover:bg-white/5 hover:text-white"
              >
                <Upload className="h-3 w-3" />
                <span>Importar</span>
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-[11px] text-zinc-400 hover:bg-white/5 hover:text-white"
              >
                <Download className="h-3 w-3" />
                <span>JSON</span>
              </button>
            </div>
          </div>

          {customPresets.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 py-4 text-center text-xs text-zinc-500">
              Nenhum preset salvo ainda. Crie um ajuste e salve acima!
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {customPresets.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-2.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      applyRecipe(p.recipe);
                      setOpen(false);
                      onToast(`Preset "${p.name}" aplicado.`);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-xs font-semibold text-white">{p.name}</div>
                    <div className="text-[10px] text-amber-300/80">{p.tag}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteCustomPreset(p.id)}
                    aria-label={`Excluir preset ${p.name}`}
                    className="rounded p-1 text-zinc-500 hover:bg-red-500/15 hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Built-in Signature Recipes */}
        <div className="space-y-2">
          <h2 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-zinc-300 uppercase">
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
            <span>Receitas de Fábrica ({BUILTIN_PRESETS.length})</span>
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {BUILTIN_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  applyRecipe(p.recipe);
                  setOpen(false);
                  onToast(`Receita "${p.name}" aplicada.`);
                }}
                className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5 text-left transition hover:border-amber-400/50 hover:bg-amber-500/[0.06]"
              >
                <div className="truncate text-xs font-semibold text-zinc-100">{p.name}</div>
                <div className="mt-0.5 text-[10px] text-zinc-400">{p.tag}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </StudioDialog>
  );
}
