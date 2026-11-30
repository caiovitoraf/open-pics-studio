import {
  Download,
  Check,
  ClipboardCopy,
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
  copyPromiseToClipboard,
  isWebpEncodingSupported,
  renderFullResolutionExport,
  runBatchExport,
  shareExportedBlob,
  triggerBlobDownload,
  willRecipeUseTiling,
  type ExportResult,
} from '../engine/ExportPipeline';
import type { LoadedImageSource } from '../engine/ImageLoader';
import type { StoredLutRecord } from '../engine/lutStorage';
import { useEditorStore } from '../store/useEditorStore';
import type { ExportFormat } from '../types/editor';
import { Button, IconButton } from '../ui/primitives';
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

  // Cancel any in-flight export if the modal closes/unmounts
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  // Automatically migrate away from WebP if browser doesn't support encoding WebP (Safari)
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
  // On phones the share sheet is how a photo reaches the gallery ("Salvar imagem").
  const preferShare =
    canWebShare && typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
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
        // Safari-safe: pass Promise<Blob> synchronously inside the click gesture!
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
            return; // User cancelled native share sheet — never show an error toast
          }
          // Transient user activation expired on iOS/Android during long render -> 1-tap synchronous share button!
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
    const isIOS =
      typeof navigator !== 'undefined' &&
      (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
    if (isIOS && arr.length > 10) {
      const msg = 'No iPhone, lotes acima de 10 fotos podem fechar a aba por falta de memória.';
      setBatchIosWarning(msg);
      setPendingBatchFiles(arr);
      onToast(msg);
      return;
    }
    await executeBatchFiles(arr);
  };

  const formatOptions: { id: ExportFormat; label: string; note: string }[] = [
    { id: 'image/jpeg', label: 'JPEG', note: 'Leve' },
    { id: 'image/png', label: 'PNG', note: 'Sem perda' },
    ...(webpSupported ? [{ id: 'image/webp' as ExportFormat, label: 'WebP', note: 'Compacto' }] : []),
  ];

  const captionPreview =
    options.customCaption?.trim() || buildDefaultGalleryCaption(recipe, dims.width, dims.height);
  const paperInk =
    PAPER_SWATCHES.find((p) => p.color === options.borderColor)?.ink ?? '#292524';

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
          <button
            type="button"
            onClick={handleConfirmPendingShare}
            className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--accent)] px-5 text-sm font-bold text-[var(--accent-ink)]"
          >
            <Share2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Salvar agora</span>
          </button>
          <button
            type="button"
            onClick={() => {
              triggerBlobDownload(pendingShare.blob, pendingShare.filename);
              setPendingShare(null);
            }}
            className="kino-pill min-h-[46px] px-4 text-xs font-semibold text-[var(--ink-1)]"
          >
            Baixar
          </button>
        </div>
      ) : busy ? (
        <button
          type="button"
          onClick={handleCancel}
          className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--danger-tone)] bg-[var(--danger-soft)] px-4 text-sm font-bold text-[var(--danger-tone)]"
        >
          <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span>Cancelar</span>
        </button>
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
            <IconButton icon={Download} label="Baixar arquivo" disabled={!imageSource} onClick={() => handleExport('download')} />
          )}
          {!preferShare && canWebShare && (
            <IconButton icon={Share2} label="Enviar" disabled={!imageSource} onClick={() => handleExport('share')} />
          )}
          {canCopyClipboard && (
            <IconButton icon={ClipboardCopy} label="Copiar foto" disabled={!imageSource} onClick={() => handleExport('copy')} />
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
      <div className="divide-y divide-[var(--border-subtle)]">
        {/* Spec Summary */}
        <div className="flex items-center justify-between gap-3 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-card)] bg-[var(--accent-soft)] text-[var(--accent)]">
              <ImageIcon className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
            </div>
            <div>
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
            <span className="font-mono-num inline-flex items-center gap-1 rounded-[var(--radius-control)] bg-[var(--lut-soft)] px-2.5 py-1 text-xs font-bold text-[var(--status-success)]">
              <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              Pronto
            </span>
          )}
        </div>

        {/* Format & Quality */}
        <div className="space-y-3 py-4">
          <div className="text-[13px] font-medium text-[var(--ink-2)]">Formato</div>
          <div className={`grid gap-2 ${formatOptions.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
            {formatOptions.map((fmt) => {
              const sel = options.format === fmt.id;
              return (
                <button
                  key={fmt.id}
                  type="button"
                  aria-pressed={sel}
                  onClick={() => updateOptions({ format: fmt.id })}
                  className={`flex min-h-[52px] flex-col items-center justify-center rounded-[var(--radius-card)] border px-2 py-2 transition active:scale-95 ${
                    sel
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--ink-1)]'
                  }`}
                >
                  <span className="font-mono-num text-xs font-bold">{fmt.label}</span>
                  <span className="text-xs text-[var(--ink-3)]">{fmt.note}</span>
                </button>
              );
            })}
          </div>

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
        </div>

        {/* Scale */}
        <div className="space-y-3 py-4">
          <div className="text-[13px] font-medium text-[var(--ink-2)]">Tamanho</div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: '1x', label: 'Original', note: `${dims.baseWidth} px` },
                { id: '2x-crisp', label: '2× nítido', note: 'Pixel art' },
                { id: 'custom', label: 'Largura', note: `${options.customWidth} px` },
              ] as const
            ).map((sc) => {
              const sel = options.scaleMode === sc.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  aria-pressed={sel}
                  onClick={() => updateOptions({ scaleMode: sc.id })}
                  className={`flex min-h-[52px] flex-col items-center justify-center rounded-[var(--radius-card)] border px-2 py-2 transition active:scale-95 ${
                    sel
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--ink-1)]'
                  }`}
                >
                  <span className="text-xs font-bold">{sc.label}</span>
                  <span className="font-mono-num text-xs text-[var(--ink-3)]">{sc.note}</span>
                </button>
              );
            })}
          </div>

          {options.scaleMode === 'custom' && (
            <SliderRow
              label="Largura"
              value={options.customWidth ?? 2400}
              min={600}
              max={6000}
              step={100}
              unit="px"
              defaultValue={2400}
              onChange={(v) => updateOptions({ customWidth: v })}
            />
          )}
        </div>

        {/* Live Gallery Frame Passe-Partout */}
        <div className="space-y-3 py-4">
          <ToggleRow
            label="Moldura"
            description="Borda de papel em volta da foto"
            checked={options.borderEnabled}
            onChange={(v) => updateOptions({ borderEnabled: v })}
          />

          {options.borderEnabled && (
            <div className="space-y-3.5 pt-1">
              {/* Frame preview: same geometry as composeFinalCanvas (ExportPipeline) + the EDITED photo */}
              {(() => {
                const fw = Math.max(1, dims.finalWidth);
                const fh = Math.max(1, dims.finalHeight);
                const pad = Math.round(Math.max(dims.width, dims.height) * options.borderPadding);
                const extraBottom = options.borderCaption ? Math.round(pad * 0.75) : 0;
                const photoW = (dims.width / fw) * 100;
                const photoH = (dims.height / fh) * 100;
                const left = ((fw - dims.width) / 2 / fw) * 100;
                const top = ((fh - dims.height - extraBottom) / 2 / fh) * 100;
                const captionTop = top + photoH;
                const aspect = fw / fh;
                const boxW = aspect >= 0.8 ? 176 : Math.round(220 * aspect);
                return (
                  <div className="flex items-center justify-center rounded-[var(--radius-card)] bg-[var(--surface-0)] p-5">
                    <div
                      className="relative shadow-2xl transition-colors"
                      style={{ width: `${boxW}px`, aspectRatio: `${fw} / ${fh}`, backgroundColor: options.borderColor }}
                    >
                      <div
                        className="absolute overflow-hidden bg-[var(--surface-2)]"
                        style={{ left: `${left}%`, top: `${top}%`, width: `${photoW}%`, height: `${photoH}%` }}
                      >
                        {previewThumbUrl ? (
                          <img
                            src={previewThumbUrl}
                            alt="Prévia da foto editada na moldura"
                            className="h-full w-full object-fill"
                          />
                        ) : previewThumbUrl === '' ? (
                          <div className="flex h-full w-full items-center justify-center px-1 text-center text-xs text-[var(--ink-3)]">
                            Prévia indisponível
                          </div>
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">
                            <Loader2 className="h-4 w-4 animate-spin text-[var(--ink-3)]" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                      {options.borderCaption && (
                        <div
                          className="font-mono-num absolute inset-x-0 flex items-center justify-center truncate px-2 text-center text-[8px] tracking-wider"
                          style={{ top: `${captionTop}%`, bottom: 0, color: paperInk }}
                        >
                          {captionPreview}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Paper Swatches */}
              <div className="grid grid-cols-3 gap-2">
                {PAPER_SWATCHES.map((sw) => {
                  const sel = options.borderColor === sw.color;
                  return (
                    <button
                      key={sw.color}
                      type="button"
                      aria-pressed={sel}
                      onClick={() => updateOptions({ borderColor: sw.color })}
                      className={`flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-control)] border text-xs font-semibold transition ${
                        sel
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--ink-1)]'
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-white/30"
                        style={{ backgroundColor: sw.color }}
                        aria-hidden="true"
                      />
                      <span>{sw.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Frame Ratio */}
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'auto', label: 'Auto' },
                    { id: '1:1', label: '1:1' },
                    { id: '4:5', label: '4:5' },
                  ] as const
                ).map((r) => {
                  const sel = options.borderRatio === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      aria-pressed={sel}
                      onClick={() => updateOptions({ borderRatio: r.id })}
                      className={`font-mono-num min-h-[44px] rounded-[var(--radius-control)] border text-xs font-bold transition ${
                        sel
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--ink-2)]'
                      }`}
                    >
                      {r.label}
                    </button>
                  );
                })}
              </div>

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
                  className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-2)] px-4 text-base text-[var(--ink-1)] placeholder:text-[var(--ink-3)] lg:text-xs"
                />
              )}
            </div>
          )}
        </div>

        {/* Batch export: secondary, folded away */}
        <details className="group pt-4">
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between text-[13px] font-medium text-[var(--ink-2)]">
            Aplicar a várias fotos (ZIP)
            <span aria-hidden="true" className="text-[var(--ink-3)] transition-transform group-open:rotate-90">›</span>
          </summary>
          <div className="flex items-center justify-between gap-3 pt-1">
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
          <button
            type="button"
            disabled={busy}
            onClick={() => batchInputRef.current?.click()}
            className="kino-pill flex min-h-[44px] shrink-0 items-center gap-1.5 px-4 text-xs font-semibold text-[var(--ink-1)] disabled:opacity-40"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <FolderArchive className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            )}
            <span>Escolher fotos</span>
          </button>
          </div>
          {batchIosWarning && (
            <div className="mt-3 space-y-2 rounded-[var(--radius-card)] bg-[var(--warning-soft)] p-3 text-xs text-[var(--warning-tone)]">
              <p>{batchIosWarning}</p>
              {pendingBatchFiles && (
                <div className="flex gap-2">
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
