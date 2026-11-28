import {
  ArrowUpRight,
  Check,
  ClipboardCopy,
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
  if (!open) return null;
  return <ExportModalInner imageSource={imageSource} luts={luts} onToast={onToast} />;
}

function ExportModalInner({ imageSource, luts, onToast }: ExportModalProps) {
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
      if (options.borderEnabled && options.borderCaption && typeof document !== 'undefined') {
        await document.fonts?.ready;
      }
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
        `${res.width}×${res.height}px · ${mb} MB${res.usedTiling ? ' (Full-Res em blocos)' : ''}`
      );

      if (mode === 'copy') {
        const ok = await copyBlobToClipboard(res.blob);
        onToast(ok ? 'Imagem copiada em alta resolução.' : 'Clipboard indisponível neste navegador.');
      } else if (mode === 'share') {
        const shared = await shareExportedBlob(res.blob, res.filename);
        if (!shared) {
          triggerBlobDownload(res.blob, res.filename);
          onToast(`Baixado em alta resolução (${res.width}×${res.height}px)`);
        } else {
          onToast('Compartilhado em resolução máxima.');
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
      onToast(`Lote de ${arr.length} fotos exportado em resolução original.`);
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
      <div className="space-y-4">
        {/* Spec Diagnostics Row */}
        <div className="flex items-center justify-between gap-3 border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2.5">
          <div className="flex items-center gap-2.5">
            <ImageIcon className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
            <div>
              <div className="font-mono-num text-xs font-semibold text-[var(--ink-1)]">
                {dims.finalWidth} × {dims.finalHeight} PX · ~{estMb} MB
              </div>
              <div className="text-[11px] text-[var(--ink-2)]">
                {soloLayerId
                  ? 'Modo Solo ativo no preview — a exportação inclui todas as camadas visíveis.'
                  : willUseTiling
                    ? 'Full-Res em blocos automático (sem emendas p/ fotos grandes)'
                    : 'Renderização GPU nativa em passo único'}
              </div>
            </div>
          </div>
          {options.format === 'image/png' && (
            <span className="font-mono-num shrink-0 border border-[var(--lut-tone)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--lut-tone)]">
              LOSSLESS
            </span>
          )}
        </div>

        {/* Format Selection Grid */}
        <div className="space-y-1.5">
          <span className="font-mono-num text-[10px] font-semibold tracking-wider text-[var(--ink-3)] uppercase">
            FORMATO
          </span>
          <div className="grid grid-cols-3 divide-x divide-[var(--border-strong)] border border-[var(--border-strong)]">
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
                aria-pressed={options.format === f.id}
                onClick={() => updateOptions({ format: f.id })}
                className={`px-3 py-2 text-left transition ${
                  options.format === f.id
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'bg-[var(--surface-0)] text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
                }`}
              >
                <div className="font-mono-num text-xs font-semibold">{f.label}</div>
                <div className="text-[10px] opacity-80">{f.sub}</div>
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

        {/* Scale Mode Grid */}
        <div className="space-y-1.5">
          <span className="font-mono-num text-[10px] font-semibold tracking-wider text-[var(--ink-3)] uppercase">
            ESCALA / RESOLUÇÃO
          </span>
          <div className="grid grid-cols-3 divide-x divide-[var(--border-strong)] border border-[var(--border-strong)]">
            {(
              [
                { id: '1x', label: '1× NATIVO', sub: 'Tamanho real' },
                { id: '2x-crisp', label: '2× CRISP', sub: 'Ideal p/ Dither' },
                { id: 'custom', label: 'CUSTOM', sub: 'Largura fixa' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={options.scaleMode === s.id}
                onClick={() => updateOptions({ scaleMode: s.id })}
                className={`px-3 py-2 text-left transition ${
                  options.scaleMode === s.id
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'bg-[var(--surface-0)] text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
                }`}
              >
                <div className="font-mono-num text-[11px] font-semibold">{s.label}</div>
                <div className="text-[10px] opacity-80">{s.sub}</div>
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

        {/* Gallery Border */}
        <div className="space-y-3 border border-[var(--border-strong)] bg-[var(--surface-0)] p-3">
          <ToggleRow
            label="Moldura de Galeria (Passe-partout)"
            description="Adiciona margem limpa ao redor da foto"
            checked={options.borderEnabled}
            onChange={(borderEnabled) => updateOptions({ borderEnabled })}
          />
          {options.borderEnabled && (
            <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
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
                  className="flex h-28 flex-col items-center justify-center border border-[var(--border-strong)]"
                >
                  <div className="h-full w-full bg-zinc-800" />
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

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[var(--ink-2)]">Papel</span>
                <div className="flex gap-1">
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
                      aria-pressed={options.borderColor === item.c}
                      onClick={() => updateOptions({ borderColor: item.c })}
                      className={`flex min-h-[38px] items-center gap-1.5 rounded-[2px] border px-2.5 py-1 text-[11px] lg:min-h-[30px] lg:px-2 ${
                        options.borderColor === item.c
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink-1)]'
                          : 'border-[var(--border-subtle)] text-[var(--ink-2)]'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 border border-white/30"
                        style={{ background: item.c }}
                      />
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[var(--ink-2)]">Quadro</span>
                <div className="flex gap-1">
                  {(['auto', '4:5', '1:1'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={options.borderRatio === r}
                      onClick={() => updateOptions({ borderRatio: r })}
                      className={`font-mono-num min-h-[38px] rounded-[2px] border px-3 py-1 text-[10px] uppercase lg:min-h-[30px] lg:px-2.5 ${
                        options.borderRatio === r
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] text-[var(--ink-2)]'
                      }`}
                    >
                      {r === 'auto' ? 'AUTO' : r}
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
                  className="font-mono-num w-full rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-1)] px-2.5 py-2 text-[11px] text-[var(--ink-1)] placeholder:text-[var(--ink-3)]"
                />
              )}
            </div>
          )}
        </div>

        {/* Progress Indicator */}
        {busy && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--accent)]">
              <span className="flex items-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                {batchStatus ?? 'Renderizando em resolução máxima…'}
              </span>
              <span className="font-mono-num">{progress}%</span>
            </div>
            <progress
              aria-label="Progresso da exportação"
              value={progress}
              max={100}
              className="studio-progress"
            />
          </div>
        )}

        {lastInfo && !busy && (
          <div className="font-mono-num flex items-center gap-2 border border-[var(--lut-tone)] bg-[#34d399]/10 px-3 py-2 text-[11px] text-[var(--lut-tone)]">
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{lastInfo}</span>
          </div>
        )}

        {/* Primary Export Actions */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || !imageSource}
            onClick={() => handleExport('download')}
            className="font-mono-num flex min-h-[44px] min-w-[170px] flex-1 items-center justify-center gap-1.5 rounded-[2px] bg-[var(--accent)] px-4 py-2.5 text-xs font-bold tracking-wider text-[var(--accent-ink)] uppercase transition hover:brightness-110 disabled:opacity-50"
          >
            <span>BAIXAR ALTA RESOLUÇÃO</span>
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </button>

          {canCopyClipboard && (
            <button
              type="button"
              disabled={busy || !imageSource}
              onClick={() => handleExport('copy')}
              title="Copiar imagem final para a área de transferência"
              className="font-mono-num flex min-h-[44px] items-center justify-center gap-1.5 rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-0)] px-3.5 text-[11px] font-semibold text-[var(--ink-1)] uppercase transition hover:border-[var(--ink-2)] disabled:opacity-50"
            >
              <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>COPIAR</span>
            </button>
          )}

          {canWebShare && (
            <button
              type="button"
              disabled={busy || !imageSource}
              onClick={() => handleExport('share')}
              className="font-mono-num flex min-h-[44px] items-center justify-center gap-1.5 rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-0)] px-3.5 text-[11px] font-semibold text-[var(--ink-1)] uppercase transition hover:border-[var(--ink-2)] disabled:opacity-50"
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>ENVIAR</span>
            </button>
          )}
        </div>

        {/* Batch Export */}
        <div className="border-t border-[var(--border-subtle)] pt-4">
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
            className="flex w-full items-center justify-between gap-3 border border-dashed border-[var(--border-strong)] bg-[var(--surface-0)] px-3.5 py-3 text-left transition hover:border-[var(--accent)] disabled:opacity-50"
          >
            <div className="flex items-center gap-3">
              <FolderArchive className="h-4 w-4 shrink-0 text-[var(--ink-2)]" aria-hidden="true" />
              <div>
                <div className="text-xs font-semibold text-[var(--ink-1)]">
                  Aplicar receita em lote (Lote → ZIP)
                </div>
                <div className="text-[11px] text-[var(--ink-3)]">
                  Selecione várias fotos e exporte em resolução original
                </div>
              </div>
            </div>
            <span className="font-mono-num shrink-0 border border-[var(--border-strong)] px-2 py-1 text-[10px] font-semibold text-[var(--ink-2)] uppercase">
              ABRIR
            </span>
          </button>
        </div>
      </div>
    </StudioDialog>
  );
}
export default ExportModal;
