import {
  Check,
  ClipboardCopy,
  Download,
  FolderArchive,
  Image as ImageIcon,
  Loader2,
  Share2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildDefaultGalleryCaption,
  computeExportDimensions,
  computeFrameLayout,
  copyPromiseToClipboard,
  drawFrameBase,
  drawFrameCaption,
  isWebpEncodingSupported,
  renderFullResolutionExport,
  runBatchExport,
  shareExportedBlob,
  triggerBlobDownload,
  willRecipeUseTiling,
  type CaptionFont,
  type CaptionSize,
  type ExportResult,
} from '../engine/ExportPipeline';
import type { LoadedImageSource } from '../engine/ImageLoader';
import { getSafeCanvasMaxArea, isIOSDevice } from '../engine/iosDiagnostics';
import type { StoredLutRecord } from '../engine/lutStorage';
import { useEditorStore } from '../store/useEditorStore';
import type { EditorRecipe, ExifMode, ExportFormat, ExportOptions } from '../types/editor';
import { Button, IconButton, SegmentedControl } from '../ui/primitives';
import { SliderRow, ToggleRow } from './SliderControl';
import { StudioDialog } from './StudioDialog';

interface ExportModalProps {
  imageSource: LoadedImageSource | null;
  luts: StoredLutRecord[];
  previewThumbUrl?: string | null;
  onToast: (msg: string) => void;
}

const PAPER_SWATCHES = [
  { color: '#ffffff', label: 'Branco', ink: '#18181b' },
  { color: '#f4f1ea', label: 'Creme', ink: '#292524' },
  { color: '#0a0a0d', label: 'Preto', ink: '#d4d4d8' },
] as const;

const FRAME_PREVIEW_MAX_W = 176;
const FRAME_PREVIEW_MAX_H = 220;

/**
 * Frame preview drawn with the SAME layout and caption code as the export
 * (`computeFrameLayout` + `drawFrameCaption`), just scaled down, so font, size and position match.
 */
function FramePreview({
  photoW,
  photoH,
  options,
  recipe,
  thumbUrl,
}: {
  photoW: number;
  photoH: number;
  options: ExportOptions;
  recipe: EditorRecipe;
  thumbUrl?: string | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [thumb, setThumb] = useState<HTMLImageElement | null>(null);

  const layout = useMemo(
    () => computeFrameLayout(Math.max(1, photoW), Math.max(1, photoH), options, getSafeCanvasMaxArea()),
    [photoW, photoH, options]
  );
  const scale = Math.min(FRAME_PREVIEW_MAX_W / layout.canvasW, FRAME_PREVIEW_MAX_H / layout.canvasH);
  const cssW = Math.max(1, Math.round(layout.canvasW * scale));
  const cssH = Math.max(1, Math.round(layout.canvasH * scale));

  useEffect(() => {
    if (!thumbUrl) {
      setThumb(null);
      return;
    }
    let alive = true;
    const img = new Image();
    img.onload = () => alive && setThumb(img);
    img.src = thumbUrl;
    return () => {
      alive = false;
    };
  }, [thumbUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    const draw = () => {
      if (cancelled) return;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale((cssW * dpr) / layout.canvasW, (cssH * dpr) / layout.canvasH);
      drawFrameBase(ctx, layout, recipe, options);
      if (thumb) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(thumb, layout.drawX, layout.drawY, layout.drawW, layout.drawH);
      } else {
        ctx.fillStyle = '#2a2a2e';
        ctx.fillRect(layout.drawX, layout.drawY, layout.drawW, layout.drawH);
      }
      drawFrameCaption(ctx, layout, recipe, options);
    };
    draw();
    // Redraw once web fonts are ready so the preview never shows a fallback font.
    void document.fonts?.ready.then(draw);
    return () => {
      cancelled = true;
    };
  }, [cssW, cssH, layout, options, recipe, thumb]);

  return (
    <div className="flex items-center justify-center rounded-[var(--radius-card)] bg-[var(--surface-0)] p-5">
      <div className="relative" style={{ width: cssW, height: cssH }}>
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="Prévia da foto na moldura, como será exportada"
          style={{ width: cssW, height: cssH, display: 'block' }}
        />
        {thumbUrl === undefined || thumbUrl === null ? (
          <Loader2
            className="absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 animate-spin text-[var(--ink-3)]"
            aria-hidden="true"
          />
        ) : null}
      </div>
    </div>
  );
}

export function ExportModal({ imageSource, luts, previewThumbUrl, onToast }: ExportModalProps) {
  const open = useEditorStore((s) => s.exportModalOpen);
  if (!open) return null;
  return (
    <ExportModalInner
      imageSource={imageSource}
      luts={luts}
      previewThumbUrl={previewThumbUrl}
      onToast={onToast}
    />
  );
}

function ExportModalInner({ imageSource, luts, previewThumbUrl, onToast }: ExportModalProps) {
  const open = useEditorStore((s) => s.exportModalOpen);
  const setOpen = useEditorStore((s) => s.setExportModalOpen);
  const recipe = useEditorStore((s) => s.recipe);
  const soloLayerId = useEditorStore((s) => s.soloLayerId);
  const options = useEditorStore((s) => s.exportOptions);
  const frameStyle = options.frameStyle ?? 'paper';
  const updateOptions = useEditorStore((s) => s.updateExportOptions);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [batchStatus, setBatchStatus] = useState<string | null>(null);
  const [batchIosWarning, setBatchIosWarning] = useState<string | null>(null);
  const [pendingBatchFiles, setPendingBatchFiles] = useState<File[] | null>(null);
  const [lastInfo, setLastInfo] = useState<string | null>(null);
  const [pendingShare, setPendingShare] = useState<ExportResult | null>(null);
  const batchInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const webpSupported = useMemo(() => isWebpEncodingSupported(), []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!webpSupported && options.format === 'image/webp') {
      updateOptions({ format: 'image/jpeg' });
    }
  }, [options.format, updateOptions, webpSupported]);

  const dims = imageSource
    ? computeExportDimensions(imageSource.meta.width, imageSource.meta.height, recipe, options)
    : { width: 0, height: 0, finalWidth: 0, finalHeight: 0, baseWidth: 0, baseHeight: 0 };

  const willUseTiling = imageSource
    ? willRecipeUseTiling(imageSource.meta.width, imageSource.meta.height, recipe)
    : false;
  const canWebShare = typeof navigator !== 'undefined' && Boolean(navigator.share);
  // Only iOS needs the share sheet to save into Photos ("Salvar imagem"). On Android the share
  // sheet has no save option and a plain download lands in the gallery, so download comes first.
  const preferShare = canWebShare && isIOSDevice();
  const canCopyClipboard =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.clipboard?.write) &&
    typeof ClipboardItem !== 'undefined';

  const estMegapixels = (dims.finalWidth * dims.finalHeight) / 1_000_000;
  const estMb =
    estMegapixels <= 0
      ? '0.0'
      : options.format === 'image/png'
        ? Math.max(0.1, estMegapixels * 1.45).toFixed(1)
        : Math.max(0.1, estMegapixels * (0.08 + Math.pow(options.quality, 4) * 0.42)).toFixed(1);

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
  };

  const handleClose = () => {
    handleCancel();
    setPendingShare(null);
    setBatchIosWarning(null);
    setPendingBatchFiles(null);
    setOpen(false);
  };

  const handleExport = async (mode: 'download' | 'share' | 'copy') => {
    if (!imageSource || busy) return;
    const ac = new AbortController();
    abortRef.current = ac;
    setBusy(true);
    setProgress(5);
    setLastInfo(null);
    setPendingShare(null);

    const runRender = async () => {
      if (options.borderEnabled && options.borderCaption && typeof document !== 'undefined') {
        await document.fonts?.ready;
      }
      return renderFullResolutionExport(
        imageSource,
        imageSource.meta.name,
        recipe,
        options,
        luts,
        setProgress,
        ac.signal
      );
    };

    try {
      if (mode === 'copy') {
        let resultRef: ExportResult | null = null;
        const blobPromise = runRender().then((res) => {
          resultRef = res;
          return res.blob;
        });
        const ok = await copyPromiseToClipboard(blobPromise);
        if (resultRef) {
          const r = resultRef as ExportResult;
          const mb = (r.blob.size / (1024 * 1024)).toFixed(2);
          setLastInfo(`${r.width}×${r.height}px · ${mb} MB`);
        }
        onToast(ok ? 'Foto copiada.' : 'Este navegador não deixa copiar imagens.');
        return;
      }

      const res = await runRender();
      const mb = (res.blob.size / (1024 * 1024)).toFixed(2);
      setLastInfo(
        `${res.width}×${res.height}px · ${mb} MB${res.usedTiling ? ' · Blocos' : ''}${
          res.cappedForPlatform ? ' · Ajustado p/ limite do navegador' : ''
        }`
      );

      if (mode === 'share') {
        try {
          const shared = await shareExportedBlob(res.blob, res.filename);
          if (!shared) {
            triggerBlobDownload(res.blob, res.filename);
            onToast(`Foto baixada (${res.width} × ${res.height} px).`);
          } else {
            onToast('Foto pronta para salvar ou enviar.');
          }
        } catch (shareErr) {
          if (shareErr instanceof DOMException && shareErr.name === 'AbortError') {
            return;
          }
          setPendingShare(res);
          onToast('Foto pronta. Toque em "Salvar agora".');
        }
      } else {
        triggerBlobDownload(res.blob, res.filename);
        onToast(`Foto salva: ${res.filename}`);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        onToast('Exportação cancelada.');
      } else {
        onToast(err instanceof Error ? err.message : 'Não deu para exportar. Tente de novo.');
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  const handleConfirmPendingShare = async () => {
    if (!pendingShare) return;
    try {
      const shared = await shareExportedBlob(pendingShare.blob, pendingShare.filename);
      if (!shared) {
        triggerBlobDownload(pendingShare.blob, pendingShare.filename);
      }
      setPendingShare(null);
      onToast('Foto pronta para salvar ou enviar.');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      triggerBlobDownload(pendingShare.blob, pendingShare.filename);
      setPendingShare(null);
      onToast('Não deu para abrir o compartilhamento. A foto foi baixada.');
    }
  };

  const executeBatchFiles = async (arr: File[]) => {
    if (arr.length === 0 || busy) return;
    const ac = new AbortController();
    abortRef.current = ac;
    setBusy(true);
    setBatchIosWarning(null);
    setPendingBatchFiles(null);
    setBatchStatus(`Preparando ${arr.length} fotos…`);
    try {
      const batch = await runBatchExport(
        arr,
        recipe,
        options,
        luts,
        (idx, total, name) => {
          setBatchStatus(`Foto ${idx} de ${total}: ${name}`);
          setProgress(Math.round((idx / total) * 100));
        },
        ac.signal
      );
      triggerBlobDownload(batch.blob, `openpics-lote-${batch.succeeded}-fotos.zip`);
      onToast(
        batch.failed.length > 0
          ? `${batch.succeeded} fotos exportadas, ${batch.failed.length} não abriram.`
          : `${batch.succeeded} fotos exportadas no tamanho original.`
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        onToast('Exportação em lote cancelada.');
      } else {
        onToast(err instanceof Error ? err.message : 'Não deu para exportar o lote.');
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
      setBatchStatus(null);
      setProgress(0);
    }
  };

  const handleBatchFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || busy) return;
    const arr = Array.from(files);
    if (isIOSDevice() && arr.length > 10) {
      const msg = 'No iPhone, lotes acima de 10 fotos podem fechar a aba por falta de memória.';
      setBatchIosWarning(msg);
      setPendingBatchFiles(arr);
      onToast(msg);
      return;
    }
    await executeBatchFiles(arr);
  };

  const formatOptions: { value: ExportFormat; label: string }[] = [
    { value: 'image/jpeg', label: 'JPEG' },
    { value: 'image/png', label: 'PNG' },
    ...(webpSupported ? [{ value: 'image/webp' as ExportFormat, label: 'WebP' }] : []),
  ];

  const formatNote =
    options.format === 'image/jpeg'
      ? 'Leve e universal para fotos'
      : options.format === 'image/png'
        ? 'Sem compressão, arquivo maior'
        : 'Compacto para web';

  const scaleOptions: { value: ExportOptions['scaleMode']; label: string }[] = [
    { value: '1x', label: 'Original' },
    { value: '2x-crisp', label: '2× nítido' },
    { value: 'custom', label: 'Largura' },
  ];

  const scaleNote =
    options.scaleMode === '1x'
      ? `Mantém ${dims.baseWidth} px de largura`
      : options.scaleMode === '2x-crisp'
        ? 'Dobra pixels sem borrar (ideal para retícula)'
        : `Redimensiona para ${options.customWidth ?? 2400} px`;


  const footerNode = (
    <div className="space-y-2">
      {busy && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--ink-2)]">
            <span className="truncate">{batchStatus ?? 'Preparando a foto…'}</span>
            <span className="font-mono-num font-bold text-[var(--accent)]">{progress}%</span>
          </div>
          <progress value={progress} max={100} className="studio-progress" />
        </div>
      )}

      {pendingShare ? (
        <div className="flex gap-2">
          <Button variant="primary" block icon={Share2} onClick={handleConfirmPendingShare}>
            Salvar agora
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              triggerBlobDownload(pendingShare.blob, pendingShare.filename);
              setPendingShare(null);
            }}
          >
            Baixar
          </Button>
        </div>
      ) : busy ? (
        <Button variant="danger" block icon={X} onClick={handleCancel}>
          Cancelar
        </Button>
      ) : (
        <div className="flex gap-2">
          <Button
            variant="primary"
            block
            disabled={!imageSource}
            icon={preferShare ? Share2 : Download}
            onClick={() => handleExport(preferShare ? 'share' : 'download')}
          >
            {preferShare ? 'Salvar na galeria' : 'Baixar foto'}
          </Button>
          {preferShare && (
            <IconButton
              icon={Download}
              label="Baixar arquivo"
              disabled={!imageSource}
              onClick={() => handleExport('download')}
            />
          )}
          {!preferShare && canWebShare && (
            <IconButton
              icon={Share2}
              label="Compartilhar"
              disabled={!imageSource}
              onClick={() => handleExport('share')}
            />
          )}
          {canCopyClipboard && (
            <IconButton
              icon={ClipboardCopy}
              label="Copiar foto"
              disabled={!imageSource}
              onClick={() => handleExport('copy')}
            />
          )}
        </div>
      )}
    </div>
  );

  return (
    <StudioDialog
      open={open}
      onClose={handleClose}
      dismissible={!busy}
      title="Exportar"
      subtitle="Processado no seu aparelho. Nada é enviado."
      footer={footerNode}
    >
      <div className="space-y-3">
        {/* Spec Summary */}
        <div className="flex items-center justify-between gap-3 rounded-[var(--radius-card)] bg-[var(--surface-2)] p-3.5">
          <div className="flex min-w-0 items-center gap-3">
            {/* The edited photo as it will be saved (same capture as the frame preview). */}
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-control)] bg-[var(--surface-3)] text-[var(--accent)]">
              {previewThumbUrl ? (
                <img src={previewThumbUrl} alt="Prévia da foto editada" className="max-h-full max-w-full object-contain" />
              ) : (
                <ImageIcon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <div className="font-mono-num text-sm font-bold text-[var(--ink-1)]">
                {dims.finalWidth} × {dims.finalHeight} px · ~{estMb} MB
              </div>
              <div className="text-xs text-[var(--ink-2)]">
                {soloLayerId
                  ? 'Todas as camadas visíveis entram na foto, não só a que você está vendo.'
                  : willUseTiling
                    ? 'Foto grande: será processada em partes, sem emendas.'
                    : 'Tamanho final da foto'}
              </div>
            </div>
          </div>
          {lastInfo && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-control)] bg-[var(--lut-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--status-success)]">
              <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              Pronto
            </span>
          )}
        </div>

        {/* Format & Quality */}
        <section className="space-y-3 rounded-[var(--radius-card)] bg-[var(--surface-2)] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[var(--ink-1)]">Formato</span>
            <span className="text-xs text-[var(--ink-3)]">{formatNote}</span>
          </div>
          <SegmentedControl
            label="Formato"
            value={options.format}
            options={formatOptions}
            onChange={(v) => updateOptions({ format: v })}
            className="bg-[var(--surface-1)]"
          />

          {options.format !== 'image/png' && (
            <SliderRow
              label="Qualidade"
              value={Math.round(options.quality * 100)}
              min={70}
              max={100}
              step={1}
              unit="%"
              defaultValue={95}
              onChange={(v) => updateOptions({ quality: v / 100 })}
            />
          )}
        </section>

        {/* Metadata (EXIF for JPEG) */}
        {options.format === 'image/jpeg' && (
          <section className="space-y-3 rounded-[var(--radius-card)] bg-[var(--surface-2)] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span className="text-[13px] font-semibold text-[var(--ink-1)]">Metadados</span>
              <span className="text-xs text-[var(--ink-3)]">
                {(options.exifMode ?? 'strip-gps') === 'strip-gps'
                  ? 'Mantém data e câmera, sem GPS'
                  : options.exifMode === 'keep-all'
                    ? 'Mantém todos os dados originais'
                    : 'Remove todos os dados'}
              </span>
            </div>
            <SegmentedControl
              label="Metadados"
              value={options.exifMode ?? 'strip-gps'}
              options={[
                { value: 'strip-gps', label: 'Sem GPS' },
                { value: 'keep-all', label: 'Tudo' },
                { value: 'strip-all', label: 'Sem dados' },
              ]}
              onChange={(v) => updateOptions({ exifMode: v as ExifMode })}
            />
          </section>
        )}

        {/* Size */}
        <section className="space-y-3 rounded-[var(--radius-card)] bg-[var(--surface-2)] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[var(--ink-1)]">Tamanho</span>
            <span className="text-xs text-[var(--ink-3)]">{scaleNote}</span>
          </div>
          <SegmentedControl
            label="Tamanho"
            value={options.scaleMode}
            options={scaleOptions}
            onChange={(v) => updateOptions({ scaleMode: v })}
            className="bg-[var(--surface-1)]"
          />

          {options.scaleMode === 'custom' && (
            <SliderRow
              label="Largura"
              value={options.customWidth ?? 2400}
              min={600}
              max={6000}
              step={100}
              unit=" px"
              defaultValue={2400}
              onChange={(v) => updateOptions({ customWidth: v })}
            />
          )}
        </section>

        {/* Classic Gallery Border & Caption */}
        <section className="space-y-3 rounded-[var(--radius-card)] bg-[var(--surface-2)] p-3.5">
          <ToggleRow
            label="Moldura"
            description="Borda de papel em volta da foto"
            checked={options.borderEnabled}
            onChange={(v) => updateOptions({ borderEnabled: v })}
          />

          {options.borderEnabled && (
            <div className="space-y-3.5 border-t border-[var(--border-subtle)] pt-3">
              <FramePreview
                photoW={dims.width}
                photoH={dims.height}
                options={options}
                recipe={recipe}
                thumbUrl={previewThumbUrl}
              />

              <SegmentedControl
                label="Tipo de moldura"
                value={frameStyle}
                options={[
                  { value: 'paper', label: 'Papel' },
                  { value: 'polaroid', label: 'Instantânea' },
                  { value: 'negative', label: 'Negativo' },
                ]}
                onChange={(v) => updateOptions({ frameStyle: v as NonNullable<ExportOptions['frameStyle']> })}
                className="bg-[var(--surface-1)]"
              />

              {/* Paper Swatches */}
              {frameStyle !== 'negative' && (
              <div className="grid grid-cols-3 gap-2">
                {PAPER_SWATCHES.map((sw) => {
                  const sel = options.borderColor === sw.color;
                  return (
                    <button
                      key={sw.color}
                      type="button"
                      aria-pressed={sel}
                      onClick={() => updateOptions({ borderColor: sw.color })}
                      className={`flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-control)] text-xs font-semibold transition-transform duration-[var(--dur-fast,160ms)] active:scale-[0.96] motion-reduce:transition-none ${
                        sel
                          ? 'bg-[var(--surface-3)] text-[var(--ink-1)] ring-2 ring-[var(--accent)]'
                          : 'bg-[var(--surface-1)] text-[var(--ink-2)] hover:text-[var(--ink-1)]'
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-[var(--border-strong)]"
                        style={{ backgroundColor: sw.color }}
                        aria-hidden="true"
                      />
                      <span>{sw.label}</span>
                    </button>
                  );
                })}
              </div>
              )}

              {/* Frame Ratio: only the paper frame can be squared */}
              {frameStyle === 'paper' && (
              <SegmentedControl
                label="Proporção da moldura"
                value={options.borderRatio}
                options={[
                  { value: 'auto', label: 'Automática' },
                  { value: '1:1', label: '1:1' },
                  { value: '4:5', label: '4:5' },
                ]}
                onChange={(v) => updateOptions({ borderRatio: v as ExportOptions['borderRatio'] })}
                className="bg-[var(--surface-1)]"
              />
              )}

              {frameStyle !== 'negative' && (
              <SliderRow
                label="Margem"
                value={Math.round(options.borderPadding * 100)}
                min={2}
                max={15}
                step={1}
                unit="%"
                defaultValue={6}
                onChange={(v) => updateOptions({ borderPadding: v / 100 })}
              />
              )}

              <ToggleRow
                label="Legenda"
                checked={options.borderCaption}
                onChange={(v) => updateOptions({ borderCaption: v })}
              />

              {options.borderCaption && (
                <input
                  type="text"
                  aria-label="Legenda personalizada da moldura"
                  value={options.customCaption}
                  onChange={(e) => updateOptions({ customCaption: e.target.value })}
                  placeholder={buildDefaultGalleryCaption(recipe, dims.width, dims.height)}
                  className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-1)] px-3.5 text-base text-[var(--ink-1)] placeholder:text-[var(--ink-3)] sm:text-sm"
                />
              )}

              {options.borderCaption && (
                <>
                  <SegmentedControl
                    label="Fonte da legenda"
                    value={options.captionFont ?? 'mono'}
                    options={[
                      { value: 'mono', label: 'Máquina' },
                      { value: 'sans', label: 'Simples' },
                      { value: 'serif', label: 'Clássica' },
                    ]}
                    onChange={(v) => updateOptions({ captionFont: v as CaptionFont })}
                    className="bg-[var(--surface-1)]"
                  />
                  <SegmentedControl
                    label="Tamanho da legenda"
                    value={options.captionSize ?? 'medium'}
                    options={[
                      { value: 'small', label: 'Pequena' },
                      { value: 'medium', label: 'Média' },
                      { value: 'large', label: 'Grande' },
                    ]}
                    onChange={(v) => updateOptions({ captionSize: v as CaptionSize })}
                    className="bg-[var(--surface-1)]"
                  />
                </>
              )}
            </div>
          )}
        </section>

        {/* Batch export */}
        <details className="group rounded-[var(--radius-card)] bg-[var(--surface-2)] px-3.5 py-2">
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between text-[13px] font-semibold text-[var(--ink-2)]">
            <span>Aplicar a várias fotos (ZIP)</span>
            <span aria-hidden="true" className="text-[var(--ink-3)] transition-transform group-open:rotate-90">
              ›
            </span>
          </summary>
          <div className="flex items-center justify-between gap-3 pt-1 pb-2">
            <p className="min-w-0 text-xs text-[var(--ink-3)]">
              Usa esta edição em outras fotos e baixa tudo num ZIP, no tamanho original.
            </p>
            <input
              ref={batchInputRef}
              type="file"
              multiple
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                handleBatchFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              icon={busy ? Loader2 : FolderArchive}
              onClick={() => batchInputRef.current?.click()}
            >
              Escolher fotos
            </Button>
          </div>
          {batchIosWarning && (
            <div className="mb-2 space-y-2 rounded-[var(--radius-card)] bg-[var(--warning-soft)] p-3 text-xs text-[var(--warning-tone)]">
              <p>{batchIosWarning}</p>
              {pendingBatchFiles && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => executeBatchFiles(pendingBatchFiles)}
                  >
                    Exportar {pendingBatchFiles.length} fotos mesmo assim
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      setBatchIosWarning(null);
                      setPendingBatchFiles(null);
                    }}
                  >
                    Cancelar
                  </Button>
                </div>
              )}
            </div>
          )}
        </details>
      </div>
    </StudioDialog>
  );
}

export default ExportModal;
