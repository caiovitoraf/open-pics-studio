import {
  ImagePlus,
  AlertTriangle,
  Loader2,
  Maximize2,
  Minus,
  Plus,
  SplitSquareHorizontal,
  SplitSquareVertical,
} from 'lucide-react';
import { memo, useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Button } from '../ui/primitives';
import { BrandMark } from './ui/BrandMark';
import { useShallow } from 'zustand/react/shallow';
import { computeCropGeometry } from '../engine/cropMath';
import type { HistogramData } from '../engine/WebGLRenderer';
import { getSelectedLayer, useEditorStore } from '../store/useEditorStore';
import type { LoadedImageMeta } from '../types/editor';

interface CanvasViewportProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  imageMeta: LoadedImageMeta | null;
  isWorkerBusy: boolean;
  isLoadingImage?: boolean;
  engineError?: string | null;
  histogram: HistogramData | null;
  supportsFloatFbo: boolean;
  onFileDrop: (file: File) => void;
  /** Remounts the WebGL engine with a fresh canvas/context, keeping the current photo and edit. */
  onRetryEngine?: () => void;
  onOpenPhoto?: () => void;
  /** Samples neutral white-balance RGB at normalized canvas coordinates (0..1, top-down). */
  onSampleWhiteBalance?: (uvX: number, uvY: number) => void;
}

function isDroppedImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|avif|hei[cf]|gif|bmp)$/i.test(file.name);
}

export const CanvasViewport = memo(function CanvasViewport({
  canvasRef,
  imageMeta,
  isWorkerBusy,
  isLoadingImage = false,
  engineError = null,
  histogram,
  supportsFloatFbo: _supportsFloatFbo,
  onFileDrop,
  onRetryEngine,
  onOpenPhoto,
  onSampleWhiteBalance,
}: CanvasViewportProps) {
  const {
    layers,
    crop,
    selectedLayerId,
    editorTab,
    maskEditingActive,
    eyedropperActive,
    lastTransitionTs,
    isComparingHold,
    splitCompareEnabled,
    splitComparePos,
    splitAxis,
    showHistogram,
    setComparingHold,
    setEyedropperActive,
    setStageZoom,
    toggleSplitCompare,
    setSplitComparePos,
    toggleHistogram,
    updateLayerMask,
    updateCrop,
    commitSnapshot,
  } = useEditorStore(
    useShallow((s) => ({
      layers: s.recipe.layers,
      crop: s.recipe.crop,
      selectedLayerId: s.selectedLayerId,
      editorTab: s.editorTab,
      maskEditingActive: s.maskEditingActive,
      eyedropperActive: s.eyedropperActive,
      lastTransitionTs: s.lastTransitionTs,
      isComparingHold: s.isComparingHold,
      splitCompareEnabled: s.splitCompareEnabled,
      splitComparePos: s.splitComparePos,
      splitAxis: s.splitAxis,
      showHistogram: s.showHistogram,
      setComparingHold: s.setComparingHold,
      setEyedropperActive: s.setEyedropperActive,
      setStageZoom: s.setStageZoom,
      toggleSplitCompare: s.toggleSplitCompare,
      setSplitComparePos: s.setSplitComparePos,
      toggleHistogram: s.toggleHistogram,
      updateLayerMask: s.updateLayerMask,
      updateCrop: s.updateCrop,
      commitSnapshot: s.commitSnapshot,
    }))
  );

  const selectedLayer = getSelectedLayer(layers, selectedLayerId);
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isInteracting, setIsInteracting] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);
  zoomRef.current = zoom;
  panRef.current = pan;

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      setStageSize({ width: rect.width, height: rect.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchStartDist = useRef<number | null>(null);
  const pinchStartZoom = useRef(1);
  const pinchStartMid = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const panAnchor = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const cropPanAnchor = useRef<{
    x: number;
    y: number;
    panX: number;
    panY: number;
    committed: boolean;
  } | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdActiveRef = useRef(false);
  const downOriginRef = useRef<{ x: number; y: number } | null>(null);
  const lastTap = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const draggingSplit = useRef(false);
  const draggingMask = useRef(false);
  const [isDraggingMaskHandle, setIsDraggingMaskHandle] = useState(false);
  const [fadePulse, setFadePulse] = useState(false);
  const maskCommittedThisDrag = useRef(false);
  const maskKeyCommitted = useRef(false);

  // Subtle <=150ms crossfade ONLY on large state jumps (Explorar, Limpar tudo), never on scrub/look tap (MO-07).
  useEffect(() => {
    if (!lastTransitionTs) return;
    setFadePulse(true);
    const id = window.setTimeout(() => setFadePulse(false), 40);
    return () => window.clearTimeout(id);
  }, [lastTransitionTs]);

  // Debounce stageZoom updates (~180ms) after zoom settles so controller renders crisp detail tiles (PF-04).
  useEffect(() => {
    const id = window.setTimeout(() => setStageZoom(zoom), 180);
    return () => window.clearTimeout(id);
  }, [zoom, setStageZoom]);

  const outDims = imageMeta ? computeCropGeometry(imageMeta.width, imageMeta.height, crop) : null;
  const turns = ((crop.quarterTurns % 4) + 4) % 4;
  const swapped = turns % 2 === 1;
  const uncroppedW = imageMeta ? (swapped ? imageMeta.height : imageMeta.width) : 1;
  const uncroppedH = imageMeta ? (swapped ? imageMeta.width : imageMeta.height) : 1;

  const cropOverlayMetrics = (() => {
    if (!imageMeta || !outDims) return null;
    const theta = Math.abs((crop.rotation * Math.PI) / 180);
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const cropWFrac = Math.min(1, Math.max(0.05, outDims.outWidth / outDims.autoZoom / uncroppedW));
    const cropHFrac = Math.min(1, Math.max(0.05, outDims.outHeight / outDims.autoZoom / uncroppedH));
    const effRotW = (outDims.outWidth * cosT + outDims.outHeight * sinT) / outDims.autoZoom;
    const effRotH = (outDims.outWidth * sinT + outDims.outHeight * cosT) / outDims.autoZoom;
    const maxOffsetX = Math.max(0, 0.5 * (1 - effRotW / uncroppedW));
    const maxOffsetY = Math.max(0, 0.5 * (1 - effRotH / uncroppedH));
    const cx = 0.5 + (crop.panX ?? 0) * maxOffsetX;
    const cy = 0.5 - (crop.panY ?? 0) * maxOffsetY;
    const left = Math.max(0, Math.min(1 - cropWFrac, cx - cropWFrac * 0.5));
    const top = Math.max(0, Math.min(1 - cropHFrac, cy - cropHFrac * 0.5));
    return {
      left,
      top,
      width: cropWFrac,
      height: cropHFrac,
      maxOffsetX,
      maxOffsetY,
      hasSlack: maxOffsetX > 0.002 || maxOffsetY > 0.002,
    };
  })();

  const fittedFrame = (() => {
    if (!outDims || stageSize.width <= 32 || stageSize.height <= 32) return null;
    const pad = stageSize.width < 640 ? 16 : 28;
    const availW = Math.max(64, stageSize.width - pad);
    const availH = Math.max(64, stageSize.height - pad);
    const frameW = editorTab === 'crop' ? uncroppedW : outDims.outWidth;
    const frameH = editorTab === 'crop' ? uncroppedH : outDims.outHeight;
    const ratio = frameW / Math.max(1, frameH);
    let w = availW;
    let h = w / ratio;
    if (h > availH) {
      h = availH;
      w = h * ratio;
    }
    return { width: Math.floor(w), height: Math.floor(h) };
  })();

  const clampPan = useCallback(
    (nx: number, ny: number, z: number) => {
      if (z <= 1.02 || !fittedFrame) return { x: 0, y: 0 };
      const maxX = Math.max(0, (fittedFrame.width * z - stageSize.width * 0.45) * 0.5 + 40);
      const maxY = Math.max(0, (fittedFrame.height * z - stageSize.height * 0.45) * 0.5 + 40);
      return {
        x: Math.min(maxX, Math.max(-maxX, nx)),
        y: Math.min(maxY, Math.max(-maxY, ny)),
      };
    },
    [fittedFrame, stageSize.height, stageSize.width]
  );

  const resetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const applyZoom = useCallback(
    (nextZoom: number) => {
      const clampedZ = Math.min(5, Math.max(0.5, Number(nextZoom.toFixed(3))));
      setZoom(clampedZ);
      if (clampedZ <= 1.02) {
        setPan({ x: 0, y: 0 });
      } else {
        setPan((prev) => clampPan(prev.x, prev.y, clampedZ));
      }
    },
    [clampPan]
  );

  const cancelHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (holdActiveRef.current) {
      holdActiveRef.current = false;
      setComparingHold(false);
    }
  }, [setComparingHold]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      applyZoom(zoomRef.current * factor);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [applyZoom]);

  useEffect(() => {
    const isInteractiveTarget = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      if (!el) return false;
      if (el.isContentEditable) return true;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'A';
    };
    const isModalOpen = () => Boolean(document.querySelector('dialog[open]'));

    const onKeyDown = (e: KeyboardEvent) => {
      if (isModalOpen() || isInteractiveTarget(e.target)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setComparingHold(true);
      } else if (e.key.toLowerCase() === 'h') {
        toggleHistogram();
      } else if (e.key === '\\') {
        toggleSplitCompare();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setComparingHold(false);
    };
    const onBlur = () => {
      cancelHoldTimer();
      setComparingHold(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [cancelHoldTimer, setComparingHold, toggleHistogram, toggleSplitCompare]);

  const isEyedropper = eyedropperActive && editorTab === 'adjust' && Boolean(imageMeta);
  const canDirectCropPan =
    !isEyedropper && editorTab === 'crop' && Boolean(cropOverlayMetrics?.hasSlack) && zoom <= 1.02;

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, a, select, [role="slider"]')) return;
    if (draggingSplit.current || draggingMask.current) return;

    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setIsInteracting(true);

    if (pointers.current.size === 1) {
      downOriginRef.current = { x: e.clientX, y: e.clientY };
      if (isEyedropper) {
        cancelHoldTimer();
        return;
      }
      const now = Date.now();
      const distFromLast = Math.hypot(e.clientX - lastTap.current.x, e.clientY - lastTap.current.y);
      if (now - lastTap.current.time < 280 && distFromLast < 28) {
        cancelHoldTimer();
        if (zoomRef.current > 1.05) resetView();
        else applyZoom(2.2);
        lastTap.current = { time: 0, x: 0, y: 0 };
        return;
      }
      lastTap.current = { time: now, x: e.clientX, y: e.clientY };

      if (canDirectCropPan) {
        cropPanAnchor.current = {
          x: e.clientX,
          y: e.clientY,
          panX: crop.panX,
          panY: crop.panY,
          committed: false,
        };
      } else {
        panAnchor.current = { x: e.clientX, y: e.clientY, px: panRef.current.x, py: panRef.current.y };
        // Hold directly on the photograph (>= 220ms without moving) -> show Original RAW!
        if (zoomRef.current <= 1.02 && !splitCompareEnabled) {
          cancelHoldTimer();
          holdTimerRef.current = window.setTimeout(() => {
            holdTimerRef.current = null;
            holdActiveRef.current = true;
            setComparingHold(true);
          }, 220);
        }
      }
    } else if (pointers.current.size === 2) {
      cancelHoldTimer();
      cropPanAnchor.current = null;
      const pts = Array.from(pointers.current.values());
      pinchStartDist.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartZoom.current = zoomRef.current;
      pinchStartMid.current = {
        x: (pts[0].x + pts[1].x) * 0.5,
        y: (pts[0].y + pts[1].y) * 0.5,
        px: panRef.current.x,
        py: panRef.current.y,
      };
      panAnchor.current = null;
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (downOriginRef.current && holdTimerRef.current !== null) {
      if (Math.hypot(e.clientX - downOriginRef.current.x, e.clientY - downOriginRef.current.y) > 8) {
        cancelHoldTimer();
      }
    }

    if (pointers.current.size === 2 && pinchStartDist.current && pinchStartMid.current) {
      const pts = Array.from(pointers.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      const nextZoom = Math.min(
        5,
        Math.max(0.5, pinchStartZoom.current * (dist / Math.max(10, pinchStartDist.current)))
      );
      setZoom(nextZoom);
      if (nextZoom <= 1.02) {
        setPan({ x: 0, y: 0 });
      } else {
        const dx = midX - pinchStartMid.current.x;
        const dy = midY - pinchStartMid.current.y;
        setPan(clampPan(pinchStartMid.current.px + dx, pinchStartMid.current.py + dy, nextZoom));
      }
    } else if (pointers.current.size === 1 && cropPanAnchor.current && fittedFrame && cropOverlayMetrics) {
      const dx = e.clientX - cropPanAnchor.current.x;
      const dy = e.clientY - cropPanAnchor.current.y;
      if (Math.hypot(dx, dy) > 3) {
        if (!cropPanAnchor.current.committed) {
          cropPanAnchor.current.committed = true;
          commitSnapshot();
        }
        const nextPanX =
          cropOverlayMetrics.maxOffsetX > 0.002
            ? Math.max(
                -1,
                Math.min(
                  1,
                  Number(
                    (
                      cropPanAnchor.current.panX +
                      dx / (fittedFrame.width * cropOverlayMetrics.maxOffsetX)
                    ).toFixed(2)
                  )
                )
              )
            : cropPanAnchor.current.panX;
        const nextPanY =
          cropOverlayMetrics.maxOffsetY > 0.002
            ? Math.max(
                -1,
                Math.min(
                  1,
                  Number(
                    (
                      cropPanAnchor.current.panY -
                      dy / (fittedFrame.height * cropOverlayMetrics.maxOffsetY)
                    ).toFixed(2)
                  )
                )
              )
            : cropPanAnchor.current.panY;
        updateCrop({ panX: nextPanX, panY: nextPanY });
      }
    } else if (pointers.current.size === 1 && panAnchor.current && zoomRef.current > 1.02) {
      const nx = panAnchor.current.px + (e.clientX - panAnchor.current.x);
      const ny = panAnchor.current.py + (e.clientY - panAnchor.current.y);
      setPan(clampPan(nx, ny, zoomRef.current));
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const wasSingleTap =
      isEyedropper &&
      e.type === 'pointerup' &&
      pointers.current.size === 1 &&
      downOriginRef.current !== null &&
      Math.hypot(e.clientX - downOriginRef.current.x, e.clientY - downOriginRef.current.y) <= 8;

    pointers.current.delete(e.pointerId);
    cancelHoldTimer();
    if (pointers.current.size < 2) {
      pinchStartDist.current = null;
      pinchStartMid.current = null;
    }
    // Smoothly re-anchor single-finger pan when dropping from 2 fingers to 1
    if (pointers.current.size === 1) {
      const remaining = Array.from(pointers.current.values())[0];
      panAnchor.current = { x: remaining.x, y: remaining.y, px: panRef.current.x, py: panRef.current.y };
    } else if (pointers.current.size === 0) {
      if (wasSingleTap && canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        const uvX = (e.clientX - rect.left) / Math.max(1, rect.width);
        const uvY = (e.clientY - rect.top) / Math.max(1, rect.height);
        if (uvX >= 0 && uvX <= 1 && uvY >= 0 && uvY <= 1) {
          onSampleWhiteBalance?.(uvX, uvY);
        }
      }
      panAnchor.current = null;
      cropPanAnchor.current = null;
      downOriginRef.current = null;
      setIsInteracting(false);
    }
  };

  const showMaskHandle =
    editorTab === 'layers' &&
    selectedLayer &&
    (selectedLayer.mask.mode === 'radial' || selectedLayer.mask.mode === 'linear') &&
    (maskEditingActive || isDraggingMaskHandle);

  const showCropOverlay = editorTab === 'crop';

  // Compute clipping indicators for RGB histogram
  const shadowClip = histogram ? (histogram.luma[0] ?? 0) > 0.65 : false;
  const highClip = histogram ? (histogram.luma[histogram.luma.length - 1] ?? 0) > 0.65 : false;

  return (
    <div className="kino-stage-aura flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* ─── UNOBSTRUCTED KINO FLUX PHOTOGRAPH STAGE ─── */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onLostPointerCapture={handlePointerUp}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          const file = e.dataTransfer.files?.[0];
          if (file && isDroppedImageFile(file)) onFileDrop(file);
        }}
        className={`relative flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden p-2 select-none [-webkit-touch-callout:none] sm:p-4 ${
          isEyedropper ? 'cursor-crosshair' : ''
        }`}
      >
        {isEyedropper && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute top-3 left-1/2 z-30 flex max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--surface-1)] py-1 pr-1.5 pl-3.5 text-xs text-[var(--ink-1)] shadow-lg"
          >
            <span className="truncate font-medium">Toque em uma área neutra (cinza/branco)</span>
            <button
              type="button"
              onClick={() => setEyedropperActive(false)}
              className="flex h-8 shrink-0 touch-manipulation items-center rounded-full bg-[var(--surface-3)] px-3 text-xs font-semibold text-[var(--accent)] hover:brightness-110 [@media(pointer:coarse)]:min-h-[44px]"
            >
              Cancelar
            </button>
          </div>
        )}
        {isDragOver && (
          <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-3xl border-2 border-dashed border-[var(--accent)] bg-[var(--overlay-scrim)]">
            <span className="rounded-full border border-[var(--accent)] bg-[var(--surface-1)] px-5 py-2.5 text-xs font-bold text-[var(--accent)]">
              Solte a foto para abrir
            </span>
          </div>
        )}

        {/* Loading or WebGL Error State */}
        {engineError ? (
          <div className="z-20 max-w-sm rounded-3xl border border-[var(--border-strong)] bg-[var(--surface-1)] p-6 text-center shadow-2xl">
            <AlertTriangle
              className="mx-auto h-8 w-8 text-[var(--danger-tone)]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <p className="mt-3 text-sm font-bold text-[var(--ink-1)]">Motor WebGL2 indisponível</p>
            <p className="mt-1 text-xs text-[var(--ink-2)]">{engineError}</p>
            <p className="mt-2 text-xs text-[var(--ink-3)]">
              Sua foto e suas edições continuam aqui. Se o erro voltar, feche outras abas pesadas ou ative a
              aceleração de hardware nas configurações do navegador.
            </p>
            {onRetryEngine && (
              <button
                type="button"
                onClick={onRetryEngine}
                className="mt-4 min-h-[44px] rounded-full bg-[var(--accent)] px-5 text-xs font-bold text-[var(--accent-ink)]"
              >
                Tentar novamente
              </button>
            )}
          </div>
        ) : (
          <>
            {isLoadingImage && (
              <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5">
                <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" aria-hidden="true" />
                <span className="text-xs text-[var(--ink-2)]">Abrindo foto…</span>
              </div>
            )}

            {/* Empty state: no demo photo, just one clear way in */}
            {!isLoadingImage && !imageMeta && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-5 px-8 text-center"
              >
                <BrandMark size={44} className="text-[#f4f4f5]" />
                <div className="space-y-1.5">
                  <p className="text-base font-semibold text-[var(--ink-1)]">Abra uma foto para começar</p>
                  <p className="text-[13px] text-[var(--ink-2)]">
                    68 filmes, efeitos e camadas. Tudo no seu aparelho, sem enviar nada.
                  </p>
                  <p className="hidden text-xs text-[var(--ink-3)] lg:block">
                    Você também pode arrastar ou colar uma foto aqui.
                  </p>
                </div>
                {onOpenPhoto && (
                  <Button variant="primary" icon={ImagePlus} onClick={onOpenPhoto}>
                    Abrir foto
                  </Button>
                )}
              </div>
            )}

            {/* Mobile zoom reset pill when zoomed */}
            {Math.abs(zoom - 1) > 0.04 && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={resetView}
                aria-label="Resetar zoom para 100%"
                className="font-mono-num absolute top-2.5 right-2.5 z-20 flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--surface-1)]/92 px-3.5 text-xs font-bold text-[var(--accent)] shadow-lg lg:hidden"
              >
                <span>{Math.round(zoom * 100)}%</span>
                <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              </button>
            )}

            {/* Mobile CPU worker busy badge */}
            {isWorkerBusy && (
              <div className="pointer-events-none absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--surface-1)]/92 px-3 py-1.5 text-xs font-bold text-[var(--accent)] lg:hidden">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Processando…</span>
              </div>
            )}

            {/* Live WebGL2 Canvas + Precision Interactive Overlays */}
            <div
              className={`relative flex h-full w-full items-center justify-center ${
                isInteracting || zoom > 1.02 ? 'will-change-transform' : ''
              }`}
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                transition: isInteracting ? 'none' : 'transform 140ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <div
                className="relative flex items-center justify-center"
                style={
                  fittedFrame
                    ? { width: `${fittedFrame.width}px`, height: `${fittedFrame.height}px` }
                    : { maxWidth: '100%', maxHeight: '100%' }
                }
              >
                <canvas
                  ref={canvasRef}
                  className={`block h-full w-full object-contain transition-opacity duration-[var(--dur-base,140ms)] motion-reduce:transition-none ${
                    imageMeta ? (fadePulse ? 'opacity-75' : 'opacity-100') : 'invisible'
                  }`}
                />

                {showCropOverlay && cropOverlayMetrics && (() => {
                  const x = Number((cropOverlayMetrics.left * 100).toFixed(3));
                  const y = Number((cropOverlayMetrics.top * 100).toFixed(3));
                  const w = Number((cropOverlayMetrics.width * 100).toFixed(3));
                  const h = Number((cropOverlayMetrics.height * 100).toFixed(3));
                  return (
                    <div className="pointer-events-none absolute inset-0 overflow-hidden">
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 100 100"
                        preserveAspectRatio="none"
                        className="absolute inset-0 h-full w-full"
                      >
                        <path
                          fillRule="evenodd"
                          fill="rgba(6, 6, 7, 0.62)"
                          d={`M0,0 H100 V100 H0 Z M${x},${y} h${w} v${h} h${-w} z`}
                        />
                      </svg>
                      <div
                        className="absolute border border-white/75"
                        style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` }}
                      >
                        <div className="absolute inset-y-0 left-1/3 w-px bg-white/35" />
                        <div className="absolute inset-y-0 left-2/3 w-px bg-white/35" />
                        <div className="absolute inset-x-0 top-1/3 h-px bg-white/35" />
                        <div className="absolute inset-x-0 top-2/3 h-px bg-white/35" />
                        {/* Corner brackets */}
                        <span className="absolute -top-[2px] -left-[2px] h-3.5 w-3.5 border-t-2 border-l-2 border-[var(--accent)]" />
                        <span className="absolute -top-[2px] -right-[2px] h-3.5 w-3.5 border-t-2 border-r-2 border-[var(--accent)]" />
                        <span className="absolute -bottom-[2px] -left-[2px] h-3.5 w-3.5 border-b-2 border-l-2 border-[var(--accent)]" />
                        <span className="absolute -right-[2px] -bottom-[2px] h-3.5 w-3.5 border-r-2 border-b-2 border-[var(--accent)]" />
                      </div>
                      {canDirectCropPan && (
                        <span className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-1 text-xs font-medium whitespace-nowrap text-[var(--ink-1)]">
                          Arraste para enquadrar
                        </span>
                      )}
                    </div>
                  );
                })()}

                {/* Spatial Mask Visual Guide (Circle / Linear line) + Draggable Crosshair */}
                {showMaskHandle && selectedLayer && (
                  <>
                    {/*
                      Mask guide drawn in the SAME geometry as the shader (shaders/common.ts):
                      distances are aspect-corrected and measured in units of the output height,
                      so the viewBox is (aspect*100) x 100 and radius/feather map 1:1.
                    */}
                    {(() => {
                      const m = selectedLayer.mask;
                      const A = outDims ? outDims.outWidth / Math.max(1, outDims.outHeight) : 1;
                      const vbW = A * 100;
                      const cx = m.centerX * vbW;
                      const cy = (1 - m.centerY) * 100;
                      const halfF = Math.max(0.005, m.feather) * 50;
                      const stroke = {
                        fill: 'none',
                        stroke: 'var(--accent)',
                        vectorEffect: 'non-scaling-stroke' as const,
                      };
                      let shapes: React.ReactNode;
                      if (m.mode === 'radial') {
                        const r = m.radius * 100;
                        shapes = (
                          <>
                            <circle cx={cx} cy={cy} r={r} {...stroke} strokeWidth={1.5} opacity={0.95} />
                            <circle cx={cx} cy={cy} r={Math.max(0, r - halfF)} {...stroke} strokeWidth={1} strokeDasharray="4 4" opacity={0.5} />
                            <circle cx={cx} cy={cy} r={r + halfF} {...stroke} strokeWidth={1} strokeDasharray="4 4" opacity={0.5} />
                          </>
                        );
                      } else {
                        // Shader: proj = dot(d, (cos a, sin a)) with y up. In SVG (y down) the normal is (cos a, -sin a)
                        // and the edge runs perpendicular to it.
                        const a = (m.angle * Math.PI) / 180;
                        const nx = Math.cos(a);
                        const ny = -Math.sin(a);
                        const tx = -ny * 400;
                        const ty = nx * 400;
                        const line = (off: number, width: number, opacity: number, dash?: string) => (
                          <line
                            x1={cx + nx * off - tx}
                            y1={cy + ny * off - ty}
                            x2={cx + nx * off + tx}
                            y2={cy + ny * off + ty}
                            {...stroke}
                            strokeWidth={width}
                            strokeDasharray={dash}
                            opacity={opacity}
                          />
                        );
                        shapes = (
                          <>
                            {line(0, 1.5, 0.95)}
                            {line(-halfF, 1, 0.5, '4 4')}
                            {line(halfF, 1, 0.5, '4 4')}
                          </>
                        );
                      }
                      return (
                        <svg
                          aria-hidden="true"
                          viewBox={`0 0 ${vbW} 100`}
                          preserveAspectRatio="none"
                          className="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-hidden"
                        >
                          {shapes}
                        </svg>
                      );
                    })()}

                    <div
                      role="slider"
                      tabIndex={0}
                      aria-label="Centro da máscara espacial"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(selectedLayer.mask.centerX * 100)}
                      aria-valuetext={`X ${Math.round(selectedLayer.mask.centerX * 100)}%, Y ${Math.round(selectedLayer.mask.centerY * 100)}%`}
                      onKeyUp={() => {
                        maskKeyCommitted.current = false;
                      }}
                      onBlur={() => {
                        maskKeyCommitted.current = false;
                      }}
                      onKeyDown={(e) => {
                        const step = 0.03;
                        const commitOnce = () => {
                          if (!maskKeyCommitted.current) {
                            maskKeyCommitted.current = true;
                            commitSnapshot();
                          }
                        };
                        if (e.key === 'ArrowLeft') {
                          e.preventDefault();
                          commitOnce();
                          updateLayerMask(selectedLayer.id, {
                            centerX: Math.max(0, Number((selectedLayer.mask.centerX - step).toFixed(2))),
                          });
                        } else if (e.key === 'ArrowRight') {
                          e.preventDefault();
                          commitOnce();
                          updateLayerMask(selectedLayer.id, {
                            centerX: Math.min(1, Number((selectedLayer.mask.centerX + step).toFixed(2))),
                          });
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          commitOnce();
                          updateLayerMask(selectedLayer.id, {
                            centerY: Math.min(1, Number((selectedLayer.mask.centerY + step).toFixed(2))),
                          });
                        } else if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          commitOnce();
                          updateLayerMask(selectedLayer.id, {
                            centerY: Math.max(0, Number((selectedLayer.mask.centerY - step).toFixed(2))),
                          });
                        }
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        draggingMask.current = true;
                        setIsDraggingMaskHandle(true);
                        maskCommittedThisDrag.current = false;
                        (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                      }}
                      onPointerMove={(e) => {
                        if (!draggingMask.current || !canvasRef.current) return;
                        e.stopPropagation();
                        if (!maskCommittedThisDrag.current) {
                          maskCommittedThisDrag.current = true;
                          commitSnapshot();
                        }
                        const rect = canvasRef.current.getBoundingClientRect();
                        const cx = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
                        const cy = Math.min(1, Math.max(0, 1 - (e.clientY - rect.top) / Math.max(1, rect.height)));
                        updateLayerMask(selectedLayer.id, {
                          centerX: Number(cx.toFixed(2)),
                          centerY: Number(cy.toFixed(2)),
                        });
                      }}
                      onPointerUp={(e) => {
                        e.stopPropagation();
                        draggingMask.current = false;
                        setIsDraggingMaskHandle(false);
                        maskCommittedThisDrag.current = false;
                      }}
                      onPointerCancel={() => {
                        draggingMask.current = false;
                        setIsDraggingMaskHandle(false);
                        maskCommittedThisDrag.current = false;
                      }}
                      onLostPointerCapture={() => {
                        draggingMask.current = false;
                        setIsDraggingMaskHandle(false);
                        maskCommittedThisDrag.current = false;
                      }}
                      style={{
                        left: `${selectedLayer.mask.centerX * 100}%`,
                        top: `${(1 - selectedLayer.mask.centerY) * 100}%`,
                        transform: `translate(-50%, -50%) scale(${(1 / zoom).toFixed(3)})`,
                      }}
                      title="Arraste para mover o centro da máscara"
                      className="absolute z-20 flex h-11 w-11 cursor-move touch-none items-center justify-center rounded-full border-2 border-[var(--accent)] bg-[#0b0b0c]/88 shadow-lg"
                    >
                      <Plus className="h-4 w-4 text-[var(--accent)]" strokeWidth={2} aria-hidden="true" />
                    </div>
                    {selectedLayer.mask.mode === 'radial' && (
                      <span className="pointer-events-none absolute bottom-2 left-1/2 z-20 -translate-x-1/2 rounded-full border border-[var(--border-subtle)] bg-[#0b0b0c]/88 px-3 py-1 text-xs font-medium whitespace-nowrap text-[var(--ink-1)]">
                        {selectedLayer.mask.invert ? 'Efeito dentro do círculo' : 'Efeito fora do círculo'}
                      </span>
                    )}
                  </>
                )}

                {/* Split-Screen Curtain Divider */}
                {splitCompareEnabled && !isComparingHold && (
                  <>
                    <span
                      style={{ transform: `scale(${(1 / zoom).toFixed(3)})`, transformOrigin: 'top left' }}
                      className="pointer-events-none absolute top-2.5 left-2.5 z-10 rounded-full border border-[var(--border-subtle)] bg-[#0b0b0c]/88 px-2.5 py-0.5 text-xs font-bold text-[var(--ink-1)]"
                    >
                      Antes
                    </span>
                    <span
                      style={{ transform: `scale(${(1 / zoom).toFixed(3)})`, transformOrigin: 'bottom right' }}
                      className="pointer-events-none absolute right-2.5 bottom-2.5 z-10 rounded-full bg-[var(--accent)] px-2.5 py-0.5 text-xs font-bold text-[var(--accent-ink)]"
                    >
                      Depois
                    </span>
                    <div
                      role="slider"
                      tabIndex={0}
                      aria-label="Divisor de comparação Antes e Depois"
                      aria-valuemin={2}
                      aria-valuemax={98}
                      aria-valuenow={Math.round(splitComparePos * 100)}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                          e.preventDefault();
                          setSplitComparePos(splitComparePos - 0.04);
                        } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                          e.preventDefault();
                          setSplitComparePos(splitComparePos + 0.04);
                        }
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        draggingSplit.current = true;
                        (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                      }}
                      onPointerMove={(e) => {
                        if (!draggingSplit.current || !canvasRef.current) return;
                        e.stopPropagation();
                        const rect = canvasRef.current.getBoundingClientRect();
                        const rel =
                          splitAxis === 0
                            ? (e.clientX - rect.left) / Math.max(1, rect.width)
                            : (e.clientY - rect.top) / Math.max(1, rect.height);
                        setSplitComparePos(rel);
                      }}
                      onPointerUp={(e) => {
                        e.stopPropagation();
                        draggingSplit.current = false;
                      }}
                      onPointerCancel={() => {
                        draggingSplit.current = false;
                      }}
                      onLostPointerCapture={() => {
                        draggingSplit.current = false;
                      }}
                      style={
                        splitAxis === 0
                          ? { left: `${splitComparePos * 100}%` }
                          : { top: `${splitComparePos * 100}%` }
                      }
                      className={
                        splitAxis === 0
                          ? 'absolute inset-y-0 z-20 -ml-[22px] flex w-11 cursor-ew-resize touch-none items-center justify-center'
                          : 'absolute inset-x-0 z-20 -mt-[22px] flex h-11 cursor-ns-resize touch-none items-center justify-center'
                      }
                    >
                      <div
                        className={
                          splitAxis === 0
                            ? 'h-full w-[2px] bg-[var(--accent)]'
                            : 'h-[2px] w-full bg-[var(--accent)]'
                        }
                      />
                      <div
                        style={{ transform: `scale(${(1 / zoom).toFixed(3)})` }}
                        className="absolute flex h-10 w-10 items-center justify-center rounded-full border-2 border-[var(--accent)] bg-[var(--surface-1)] text-xs font-bold text-[var(--accent)] shadow-lg"
                      >
                        {splitAxis === 0 ? (
                          <SplitSquareHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                          <SplitSquareVertical className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        )}
                      </div>
                    </div>
                  </>
                )}

                {isComparingHold && (
                  <div
                    style={{
                      transform: `translateX(-50%) scale(${(1 / zoom).toFixed(3)})`,
                      transformOrigin: 'top center',
                    }}
                    className="pointer-events-none absolute top-3 left-1/2 rounded-full bg-[var(--accent)] px-3 py-1 text-xs font-bold text-[var(--accent-ink)] shadow-lg"
                  >
                    Original
                  </div>
                )}
              </div>
            </div>

            {/* Histogram: floats over the stage corner, never pushes the photo (B9) */}
            {showHistogram && histogram && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={toggleHistogram}
                aria-label="Fechar histograma"
                className="absolute bottom-3 left-3 z-20 w-40 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-1)]/92 p-2.5 text-left shadow-xl lg:w-48"
              >
                <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-[var(--ink-2)]">
                  <span>Histograma</span>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`h-2 w-2 rounded-full ${shadowClip ? 'bg-[var(--ink-2)]' : 'bg-white/15'}`}
                      title="Clipping de sombras"
                    />
                    <span
                      className={`h-2 w-2 rounded-full ${highClip ? 'bg-[var(--danger-tone)]' : 'bg-white/15'}`}
                      title="Clipping de altas luzes"
                    />
                  </div>
                </div>
                <svg
                  role="img"
                  aria-label="Histograma RGB dos canais vermelho, verde, azul e luminância"
                  viewBox="0 0 64 32"
                  className="h-12 w-full overflow-visible"
                  preserveAspectRatio="none"
                >
                  <HistogramPath values={histogram.r} color="rgba(248,113,113,0.48)" />
                  <HistogramPath values={histogram.g} color="rgba(74,222,128,0.48)" />
                  <HistogramPath values={histogram.b} color="rgba(96,165,250,0.48)" />
                  <HistogramPath values={histogram.luma} color="rgba(255,255,255,0.48)" stroke />
                </svg>
              </button>
            )}

            {/* Desktop Floating Zoom Pill */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute right-3 bottom-3 z-20 hidden items-center gap-0.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface-1)]/92 p-1 shadow-xl lg:flex"
            >
              <button
                type="button"
                onClick={() => applyZoom(zoomRef.current / 1.25)}
                aria-label="Diminuir zoom"
                className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-2)] hover:bg-[var(--pill-hover)] hover:text-[var(--ink-1)]"
              >
                <Minus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={resetView}
                aria-label="Resetar zoom para 100%"
                className="font-mono-num min-w-[3.25rem] px-1.5 text-center text-xs font-bold text-[var(--ink-1)] hover:text-[var(--accent)]"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => applyZoom(zoomRef.current * 1.25)}
                aria-label="Aumentar zoom"
                className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-2)] hover:bg-[var(--pill-hover)] hover:text-[var(--ink-1)]"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              </button>
              {Math.abs(zoom - 1) > 0.02 && (
                <button
                  type="button"
                  onClick={resetView}
                  aria-label="Ajustar à tela"
                  className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--accent)] hover:bg-[var(--pill-hover)]"
                >
                  <Maximize2 className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
});

function HistogramPath({
  values,
  color,
  stroke = false,
  height = 32,
}: {
  values: number[];
  color: string;
  stroke?: boolean;
  height?: number;
}) {
  const usable = height - 2;
  const pts = values.map((v, i) => `${i},${(height - v * usable).toFixed(2)}`).join(' ');
  if (stroke) {
    return <polyline fill="none" stroke={color} strokeWidth="0.7" points={pts} />;
  }
  return <polygon fill={color} points={`0,${height} ${pts} 63,${height}`} />;
}
