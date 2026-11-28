import {
  Check,
  ClipboardCopy,
  Download,
  FolderArchive,
  Image as ImageIcon,
  Loader2,
  Share2,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
  buildDefaultGalleryCaption,
  computeExportDimensions,
  copyBlobToClipboard,
  renderFullResolutionExport,
  runBatchExport,
  shareExportedBlob,
  triggerBlobDownload,
  willRecipeUseTiling,
} from '../engine/ExportPipeline';
import type { LoadedImageSource } from '../engine/ImageLoader';
import type { StoredLutRecord } from '../engine/lutStorage';
import { useEditorStore } from '../store/useEditorStore';
import type { ExportFormat } from '../types/editor';
import { SliderRow, ToggleRow } from './SliderControl';
import { StudioDialog } from './StudioDialog';

interface ExportModalProps {
  imageSource: LoadedImageSource | null;
  luts: StoredLutRecord[];
  onToast: (msg: string) => void;
}

export function ExportModal({ imageSource, luts, onToast }: ExportModalProps) {
  const open = useEditorStore((s) => s.exportModalOpen);
  const setOpen = useEditorStore((s) => s.setExportModalOpen);
  const recipe = useEditorStore((s) => s.recipe);
  const soloLayerId = useEditorStore((s) => s.soloLayerId);
  const options = useEditorStore((s) => s.exportOptions);
  const updateOptions = useEditorStore((s) => s.updateExportOptions);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [batchStatus, setBatchStatus] = useState<string | null>(null);
  const [lastInfo, setLastInfo] = useState<string | null>(null);
  const batchInputRef = useRef<HTMLInputElement>(null);

  const dims = imageSource
    ? computeExportDimensions(imageSource.meta.width, imageSource.meta.height, recipe, options)
    : { width: 0, height: 0, finalWidth: 0, finalHeight: 0, baseWidth: 0, baseHeight: 0 };

  const willUseTiling = imageSource
    ? willRecipeUseTiling(imageSource.meta.width, imageSource.meta.height, recipe)
    : false;
  const canWebShare = typeof navigator !== 'undefined' && Boolean(navigator.share);
  const canCopyClipboard =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.clipboard?.write) &&
    typeof ClipboardItem !== 'undefined';

  const estMegapixels = (dims.finalWidth * dims.finalHeight) / 1_000_000;
  const estMb =
    options.format === 'image/png'
      ? (estMegapixels * 1.45).toFixed(1)
      : (estMegapixels * (0.18 + (options.quality - 0.8) * 1.8)).toFixed(1);

  const handleExport = async (mode: 'download' | 'share' | 'copy') => {
    if (!imageSource || busy) return;
    setBusy(true);
    setProgress(5);
    setLastInfo(null);
    try {
      const res = await renderFullResolutionExport(
        imageSource.fullBitmap,
        imageSource.meta.name,
        recipe,
        options,
        luts,
        setProgress
      );
      const mb = (res.blob.size / (1024 * 1024)).toFixed(2);
      setLastInfo(
        `${res.width}×${res.height}px · ${mb} MB${res.usedTiling ? ' (Tiled Full-Res)' : ''}`
      );

      if (mode === 'copy') {
        const ok = await copyBlobToClipboard(res.blob);
        onToast(ok ? 'Imagem copiada em alta resolução!' : 'Clipboard indisponível neste navegador.');
      } else if (mode === 'share') {
        const shared = await shareExportedBlob(res.blob, res.filename);
        if (!shared) {
          triggerBlobDownload(res.blob, res.filename);
          onToast(`Baixado em alta resolução (${res.width}×${res.height}px)`);
        } else {
          onToast('Compartilhado em resolução máxima!');
        }
      } else {
        triggerBlobDownload(res.blob, res.filename);
        onToast(`Exportado: ${res.filename} (${res.width}×${res.height}px)`);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao exportar imagem.');
    } finally {
      setBusy(false);
    }
  };

  const handleBatchFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || busy) return;
    setBusy(true);
    setBatchStatus(`Preparando ${files.length} fotos…`);
    try {
      const arr = Array.from(files);
      const zipBlob = await runBatchExport(arr, recipe, options, luts, (idx, total, name) => {
        setBatchStatus(`Processando ${idx}/${total}: ${name}`);
        setProgress(Math.round((idx / total) * 100));
      });
      triggerBlobDownload(zipBlob, `openpics-lote-${arr.length}-fotos.zip`);
      onToast(`Lote de ${arr.length} fotos exportado em resolução original!`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro no processamento em lote.');
    } finally {
      setBusy(false);
      setBatchStatus(null);
      setProgress(0);
    }
  };

  return (
    <StudioDialog
      open={open}
      onClose={() => setOpen(false)}
      title="Exportar em Alta Resolução"
      subtitle="Renderização dedicada na resolução nativa — 100% local, sem compressão forçada."
    >
      <div className="space-y-5">
        {/* Output Diagnostics Banner */}
        <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-3.5 py-3">
          <div className="flex items-center gap-2.5">
            <ImageIcon className="h-4 w-4 text-amber-400" />
            <div>
              <div className="font-mono-num text-xs font-semibold text-white">
                {dims.finalWidth} × {dims.finalHeight} px · ~{estMb} MB
              </div>
              <div className="text-[11px] text-zinc-400">
                {soloLayerId
                  ? 'Nota: modo Solo ativo no preview — o export inclui todas as camadas visíveis.'
                  : willUseTiling
                    ? 'Tiled Full-Res automático (sem emendas p/ fotos gigantes)'
                    : 'Renderização Single-Pass GPU nativa'}
              </div>
            </div>
          </div>
          {options.format === 'image/png' && (
            <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              LOSSLESS
            </span>
          )}
        </div>

        {/* Format Selection */}
        <div className="space-y-2">
          <span className="text-xs font-medium text-zinc-300">Formato</span>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'image/png', label: 'PNG', sub: 'Sem perdas' },
                { id: 'image/jpeg', label: 'JPEG', sub: 'Compacto' },
                { id: 'image/webp', label: 'WebP', sub: 'Moderno' },
              ] as { id: ExportFormat; label: string; sub: string }[]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => updateOptions({ format: f.id })}
                className={`rounded-xl border px-3 py-2 text-left transition ${
                  options.format === f.id
                    ? 'border-amber-400 bg-amber-500/15 text-white'
                    : 'border-white/10 bg-white/[0.02] text-zinc-300 hover:bg-white/5'
                }`}
              >
                <div className="text-xs font-semibold">{f.label}</div>
                <div className="text-[10px] text-zinc-400">{f.sub}</div>
              </button>
            ))}
          </div>
        </div>

        {options.format !== 'image/png' && (
          <SliderRow
            label="Qualidade de Compressão"
            value={Math.round(options.quality * 100)}
            min={80}
            max={100}
            step={1}
            unit="%"
            defaultValue={95}
            onChange={(v) => updateOptions({ quality: v / 100 })}
          />
        )}

        {/* Scale Mode */}
        <div className="space-y-2">
          <span className="text-xs font-medium text-zinc-300">Resolução / Escala</span>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: '1x', label: '1× Original', sub: 'Tamanho nativo' },
                { id: '2x-crisp', label: '2× Crisp', sub: 'Ideal p/ Dither' },
                { id: 'custom', label: 'Custom', sub: 'Largura fixa' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => updateOptions({ scaleMode: s.id })}
                className={`rounded-xl border px-3 py-2 text-left transition ${
                  options.scaleMode === s.id
                    ? 'border-amber-400 bg-amber-500/15 text-white'
                    : 'border-white/10 bg-white/[0.02] text-zinc-300 hover:bg-white/5'
                }`}
              >
                <div className="text-xs font-semibold">{s.label}</div>
                <div className="text-[10px] text-zinc-400">{s.sub}</div>
              </button>
            ))}
          </div>
          {options.scaleMode === 'custom' && (
            <div className="pt-1">
              <SliderRow
                label="Largura Final"
                value={options.customWidth ?? 2400}
                min={600}
                max={6000}
                step={100}
                unit="px"
                defaultValue={2400}
                onChange={(customWidth) => updateOptions({ customWidth })}
              />
            </div>
          )}
        </div>

        {/* Optional Studio Gallery Border with Live Preview */}
        <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
          <ToggleRow
            label="Moldura de Galeria (Passe-partout)"
            description="Adiciona margem limpa ao redor da foto (opcional)"
            checked={options.borderEnabled}
            onChange={(borderEnabled) => updateOptions({ borderEnabled })}
          />
          {options.borderEnabled && (
            <div className="space-y-3 border-t border-white/10 pt-3">
              {/* Mini live schematic preview of the border */}
              <div className="flex justify-center">
                <div
                  style={{
                    background: options.borderColor,
                    padding: `${Math.round(options.borderPadding * 140)}px`,
                    aspectRatio:
                      options.borderRatio === '1:1'
                        ? '1 / 1'
                        : options.borderRatio === '4:5'
                          ? '4 / 5'
                          : `${dims.width || 4} / ${dims.height || 5}`,
                  }}
                  className="flex h-28 flex-col items-center justify-center rounded border border-white/20 shadow-md"
                >
                  <div className="h-full w-full rounded-[2px] bg-gradient-to-br from-zinc-700 to-zinc-900" />
                  {options.borderCaption && (
                    <span
                      className={`font-mono-num mt-1 max-w-full truncate text-[6px] tracking-wider ${
                        options.borderColor === '#0a0a0d' ? 'text-zinc-400' : 'text-zinc-600'
                      }`}
                    >
                      {options.customCaption?.trim() ||
                        buildDefaultGalleryCaption(recipe, dims.width, dims.height)}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-zinc-300">Cor do Papel</span>
                <div className="flex gap-1.5">
                  {(
                    [
                      { c: '#ffffff', label: 'Branco' },
                      { c: '#f4f1ea', label: 'Creme' },
                      { c: '#0a0a0d', label: 'Preto' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.c}
                      type="button"
                      onClick={() => updateOptions({ borderColor: item.c })}
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] ${
                        options.borderColor === item.c
                          ? 'border-amber-400 bg-amber-500/15 text-white'
                          : 'border-white/10 text-zinc-400'
                      }`}
                    >
                      <span
                        className="h-3 w-3 rounded-full border border-white/25"
                        style={{ background: item.c }}
                      />
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-zinc-300">Proporção do Quadro</span>
                <div className="flex gap-1.5">
                  {(['auto', '4:5', '1:1'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => updateOptions({ borderRatio: r })}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] ${
                        options.borderRatio === r
                          ? 'border-amber-400 bg-amber-500/15 text-white'
                          : 'border-white/10 text-zinc-400'
                      }`}
                    >
                      {r === 'auto' ? 'Auto' : r}
                    </button>
                  ))}
                </div>
              </div>

              <SliderRow
                label="Espessura da Margem"
                value={Math.round(options.borderPadding * 100)}
                min={3}
                max={15}
                step={1}
                unit="%"
                defaultValue={6}
                onChange={(v) => updateOptions({ borderPadding: v / 100 })}
              />
              <ToggleRow
                label="Assinatura Técnica Discreta"
                checked={options.borderCaption}
                onChange={(borderCaption) => updateOptions({ borderCaption })}
              />
              {options.borderCaption && (
                <input
                  type="text"
                  aria-label="Legenda técnica da moldura de galeria"
                  value={options.customCaption ?? ''}
                  onChange={(e) => updateOptions({ customCaption: e.target.value })}
                  placeholder={buildDefaultGalleryCaption(recipe, dims.width, dims.height)}
                  className="font-mono-num w-full rounded-lg border border-white/10 bg-[#18181f] px-2.5 py-1.5 text-[11px] text-zinc-200 placeholder:text-zinc-500 outline-none focus:border-amber-400/60"
                />
              )}
            </div>
          )}
        </div>

        {/* Progress Indicator */}
        {busy && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-amber-200">
              <span className="flex items-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {batchStatus ?? 'Renderizando em resolução máxima…'}
              </span>
              <span className="font-mono-num">{progress}%</span>
            </div>
            <progress
              aria-label="Progresso da exportação"
              value={progress}
              max={100}
              className="h-2 w-full overflow-hidden rounded-full"
            />
          </div>
        )}

        {lastInfo && !busy && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            <Check className="h-4 w-4 shrink-0" />
            <span>Último export: {lastInfo}</span>
          </div>
        )}

        {/* Primary Export Actions */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || !imageSource}
            onClick={() => handleExport('download')}
            className="flex min-w-[170px] flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            <span>Baixar Alta Resolução</span>
          </button>

          {canCopyClipboard && (
            <button
              type="button"
              disabled={busy || !imageSource}
              onClick={() => handleExport('copy')}
              title="Copiar imagem final para a área de transferência"
              className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-3 text-xs font-medium text-white transition hover:bg-white/10 disabled:opacity-50"
            >
              <ClipboardCopy className="h-4 w-4" />
              <span>Copiar</span>
            </button>
          )}

          {canWebShare && (
            <button
              type="button"
              disabled={busy || !imageSource}
              onClick={() => handleExport('share')}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-3 text-xs font-medium text-white transition hover:bg-white/10 disabled:opacity-50"
            >
              <Share2 className="h-4 w-4" />
              <span>Enviar</span>
            </button>
          )}
        </div>

        {/* Batch Export Section */}
        <div className="border-t border-white/10 pt-4">
          <input
            ref={batchInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              handleBatchFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => batchInputRef.current?.click()}
            className="flex w-full items-center justify-between rounded-xl border border-dashed border-white/15 bg-white/[0.02] px-4 py-3 text-left transition hover:border-amber-400/50 hover:bg-white/[0.04] disabled:opacity-50"
          >
            <div className="flex items-center gap-3">
              <FolderArchive className="h-5 w-5 text-zinc-400" />
              <div>
                <div className="text-xs font-semibold text-zinc-200">
                  Aplicar receita em lote (Batch → ZIP)
                </div>
                <div className="text-[11px] text-zinc-500">
                  Selecione várias fotos e exporte todas em resolução original
                </div>
              </div>
            </div>
            <span className="rounded-lg bg-white/5 px-2.5 py-1 text-[11px] font-medium text-zinc-300">
              Selecionar
            </span>
          </button>
        </div>
      </div>
    </StudioDialog>
  );
}
