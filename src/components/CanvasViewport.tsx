import {
  BarChart3,
  Eye,
  Layers,
  Loader2,
  Maximize2,
  Minus,
  Plus,
  SplitSquareHorizontal,
  SplitSquareVertical,
} from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { getLayerDisplayName } from '../effects/registry';
import { computeCropGeometry } from '../engine/cropMath';
import type { HistogramData } from '../engine/WebGLRenderer';
import { getSelectedLayer, useEditorStore } from '../store/useEditorStore';
import type { LoadedImageMeta } from '../types/editor';

interface CanvasViewportProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  imageMeta: LoadedImageMeta | null;
  isWorkerBusy: boolean;
  histogram: HistogramData | null;
  supportsFloatFbo: boolean;
  onFileDrop: (file: File) => void;
}

export function CanvasViewport({
  canvasRef,
  imageMeta,
  isWorkerBusy,
  histogram,
  supportsFloatFbo,
  onFileDrop,
}: CanvasViewportProps) {
  const {
    layers,
    crop,
    studioMode,
    selectedLayerId,
    soloLayerId,
    activeTab,
    isComparingHold,
    splitCompareEnabled,
    splitComparePos,
    splitAxis,
    showHistogram,
    setComparingHold,
    toggleSplitCompare,
    toggleSplitAxis,
    setSplitComparePos,
    toggleHistogram,
    updateLayerMask,
    commitSnapshot,
  } = useEditorStore(
    useShallow((s) => ({
      layers: s.recipe.layers,
      crop: s.recipe.crop,
      studioMode: s.studioMode,
      selectedLayerId: s.selectedLayerId,
      soloLayerId: s.soloLayerId,
      activeTab: s.activeTab,
      isComparingHold: s.isComparingHold,
      splitCompareEnabled: s.splitCompareEnabled,
      splitComparePos: s.splitComparePos,
      splitAxis: s.splitAxis,
      showHistogram: s.showHistogram,
      setComparingHold: s.setComparingHold,
      toggleSplitCompare: s.toggleSplitCompare,
      toggleSplitAxis: s.toggleSplitAxis,
      setSplitComparePos: s.setSplitComparePos,
      toggleHistogram: s.toggleHistogram,
      updateLayerMask: s.updateLayerMask,
      commitSnapshot: s.commitSnapshot,
    }))
  );

  const selectedLayer = getSelectedLayer(layers, selectedLayerId);
  const stageRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isInteracting, setIsInteracting] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchStartDist = useRef<number | null>(null);
  const pinchStartZoom = useRef(1);
  const panAnchor = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const lastTap = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const draggingSplit = useRef(false);
  const draggingMask = useRef(false);
  const maskCommittedThisDrag = useRef(false);

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      setZoom((z) => {
        const next = Math.min(5, Math.max(0.5, Number((z * factor).toFixed(3))));
        if (next <= 1.02 && z > 1.02) setPan({ x: 0, y: 0 });
        return next;
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Keyboard shortcuts (ignored while any native <dialog> is open or form control is focused)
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
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setComparingHold(true);
      } else if (e.key.toLowerCase() === 'h' && !e.ctrlKey && !e.metaKey) {
        toggleHistogram();
      } else if (e.key === '\\') {
        toggleSplitCompare();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setComparingHold(false);
    };
    const onBlur = () => setComparingHold(false);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [setComparingHold, toggleHistogram, toggleSplitCompare]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, a, select, [role="slider"]')) return;
    if (draggingSplit.current || draggingMask.current) return;

    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setIsInteracting(true);

    if (pointers.current.size === 1) {
      const now = Date.now();
      const distFromLast = Math.hypot(e.clientX - lastTap.current.x, e.clientY - lastTap.current.y);
      if (now - lastTap.current.time < 280 && distFromLast < 28) {
        if (zoom > 1.05) resetView();
        else setZoom(2.2);
        lastTap.current = { time: 0, x: 0, y: 0 };
      } else {
        lastTap.current = { time: now, x: e.clientX, y: e.clientY };
      }
      panAnchor.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
    } else if (pointers.current.size === 2) {
      const pts = Array.from(pointers.current.values());
      pinchStartDist.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartZoom.current = zoom;
      panAnchor.current = null;
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.current.size === 2 && pinchStartDist.current) {
      const pts = Array.from(pointers.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const nextZoom = Math.min(5, Math.max(0.5, pinchStartZoom.current * (dist / pinchStartDist.current)));
      setZoom(nextZoom);
      if (nextZoom <= 1.02) setPan({ x: 0, y: 0 });
    } else if (pointers.current.size === 1 && panAnchor.current && zoom > 1.02) {
      setPan({
        x: panAnchor.current.px + (e.clientX - panAnchor.current.x),
        y: panAnchor.current.py + (e.clientY - panAnchor.current.y),
      });
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinchStartDist.current = null;
    if (pointers.current.size === 0) {
      panAnchor.current = null;
      setIsInteracting(false);
    }
  };

  const outDims = imageMeta ? computeCropGeometry(imageMeta.width, imageMeta.height, crop) : null;
  const activeLayers = soloLayerId
    ? layers.filter((l) => l.id === soloLayerId)
    : layers.filter((l) => l.enabled);

  const showMaskHandle =
    activeTab === 'mask' &&
    selectedLayer &&
    (selectedLayer.mask.mode === 'radial' || selectedLayer.mask.mode === 'linear');

  const showCropOverlay = activeTab === 'crop';

  return (
    <div
      ref={stageRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file && file.type.startsWith('image/')) onFileDrop(file);
      }}
      className="relative flex flex-1 touch-none select-none items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_50%_40%,#171720_0%,#0a0a0d_72%)] p-3 sm:p-5"
    >
      {isDragOver && (
        <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-2xl border-2 border-dashed border-amber-400/80 bg-amber-500/10 backdrop-blur-xs">
          <span className="rounded-full bg-[#0a0a0d]/90 px-4 py-2 text-sm font-medium text-amber-200">
            Solte a foto para abrir em resolução original
          </span>
        </div>
      )}

      {/* Top-Left Status Pill */}
      <div className="pointer-events-none absolute top-3 left-3 z-20 flex max-w-[58%] flex-wrap items-center gap-1.5">
        <div className="flex items-center gap-1.5 rounded-full border border-white/10 bg-[#0d0d12]/85 px-2.5 py-1 text-[11px] text-zinc-300 backdrop-blur-md">
          <span className={`h-1.5 w-1.5 rounded-full ${activeLayers.length > 0 ? 'bg-amber-400' : 'bg-zinc-500'}`} />
          {studioMode === 'layers' && (
            <span className="flex items-center gap-0.5 text-[10px] font-semibold text-sky-300">
              <Layers className="h-3 w-3" />
              {activeLayers.length}
            </span>
          )}
          <span className="truncate">
            {activeLayers.length === 0
              ? 'RAW Limpo'
              : activeLayers.map((l) => getLayerDisplayName(l)).join(' → ')}
          </span>
          {soloLayerId && (
            <span className="rounded bg-amber-500/25 px-1 text-[9px] font-bold text-amber-300">SOLO</span>
          )}
        </div>

        {outDims && (
          <div className="font-mono-num hidden items-center gap-1.5 rounded-full border border-white/10 bg-[#0d0d12]/80 px-2.5 py-1 text-[10px] text-zinc-400 backdrop-blur-md sm:flex">
            <span>
              {outDims.outWidth}×{outDims.outHeight}
            </span>
            <span className="text-zinc-600">·</span>
            <span>{supportsFloatFbo ? 'GL2 16F' : 'GL2'}</span>
          </div>
        )}

        {isWorkerBusy && (
          <div className="flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-1 text-[11px] text-amber-200 backdrop-blur-md">
            <Loader2 className="h-3 w-3 animate-spin" />
            <span>Processando…</span>
          </div>
        )}
      </div>

      {/* Top-Right Utility Controls */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute top-3 right-3 z-20 flex items-center gap-1.5"
      >
        <button
          type="button"
          onPointerDown={() => setComparingHold(true)}
          onPointerUp={() => setComparingHold(false)}
          onPointerCancel={() => setComparingHold(false)}
          onPointerLeave={() => setComparingHold(false)}
          onKeyDown={(e) => {
            if (e.code === 'Space' || e.key === 'Enter') {
              e.preventDefault();
              setComparingHold(true);
            }
          }}
          onKeyUp={(e) => {
            if (e.code === 'Space' || e.key === 'Enter') setComparingHold(false);
          }}
          onBlur={() => setComparingHold(false)}
          title="Segurar para ver foto original intacta (Espaço)"
          aria-label="Segurar para comparar com original"
          aria-pressed={isComparingHold}
          className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium backdrop-blur-md transition sm:h-8 ${
            isComparingHold
              ? 'border-amber-400 bg-amber-500/25 text-amber-200'
              : 'border-white/10 bg-[#0d0d12]/85 text-zinc-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <Eye className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Original</span>
        </button>

        <button
          type="button"
          onClick={toggleSplitCompare}
          title="Comparação cortina Antes/Depois (\)"
          aria-label="Alternar comparação antes e depois"
          aria-pressed={splitCompareEnabled}
          className={`flex h-9 w-9 items-center justify-center rounded-lg border backdrop-blur-md transition sm:h-8 sm:w-8 ${
            splitCompareEnabled
              ? 'border-amber-400 bg-amber-500/25 text-amber-200'
              : 'border-white/10 bg-[#0d0d12]/85 text-zinc-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          {splitAxis === 0 ? (
            <SplitSquareHorizontal className="h-3.5 w-3.5" />
          ) : (
            <SplitSquareVertical className="h-3.5 w-3.5" />
          )}
        </button>

        {splitCompareEnabled && (
          <button
            type="button"
            onClick={toggleSplitAxis}
            title="Alternar cortina Vertical / Horizontal"
            aria-label="Alternar direção da cortina de comparação"
            aria-pressed={splitAxis === 1}
            className="flex h-9 items-center justify-center rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 text-[10px] font-semibold text-amber-200 backdrop-blur-md sm:h-8"
          >
            {splitAxis === 0 ? 'V' : 'H'}
          </button>
        )}

        <button
          type="button"
          onClick={toggleHistogram}
          title="Histograma RGB (H)"
          aria-label="Alternar histograma RGB"
          aria-pressed={showHistogram}
          className={`flex h-9 w-9 items-center justify-center rounded-lg border backdrop-blur-md transition sm:h-8 sm:w-8 ${
            showHistogram
              ? 'border-amber-400 bg-amber-500/25 text-amber-200'
              : 'border-white/10 bg-[#0d0d12]/85 text-zinc-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <BarChart3 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Live WebGL2 Canvas + Interactive Overlays */}
      <div
        className="relative flex max-h-full max-w-full items-center justify-center will-change-transform"
        style={{
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          transition: isInteracting ? 'none' : 'transform 120ms ease-out',
        }}
      >
        <canvas
          ref={canvasRef}
          className="block max-h-[calc(100dvh-268px)] max-w-full rounded-lg object-contain shadow-[0_18px_60px_rgba(0,0,0,0.7)] ring-1 ring-white/10 lg:max-h-[calc(100dvh-215px)]"
        />

        {showCropOverlay && (
          <div className="pointer-events-none absolute inset-0 rounded-lg ring-1 ring-amber-400/60">
            <div className="absolute inset-y-0 left-1/3 w-px bg-white/30" />
            <div className="absolute inset-y-0 left-2/3 w-px bg-white/30" />
            <div className="absolute inset-x-0 top-1/3 h-px bg-white/30" />
            <div className="absolute inset-x-0 top-2/3 h-px bg-white/30" />
          </div>
        )}

        {/* Keyboard & pointer accessible Spatial Mask center handle */}
        {showMaskHandle && selectedLayer && (
          <div
            role="slider"
            tabIndex={0}
            aria-label="Centro da máscara espacial"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(selectedLayer.mask.centerX * 100)}
            onKeyDown={(e) => {
              const step = 0.03;
              if (e.key === 'ArrowLeft') {
                e.preventDefault();
                commitSnapshot();
                updateLayerMask(selectedLayer.id, {
                  centerX: Math.max(0, Number((selectedLayer.mask.centerX - step).toFixed(2))),
                });
              } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                commitSnapshot();
                updateLayerMask(selectedLayer.id, {
                  centerX: Math.min(1, Number((selectedLayer.mask.centerX + step).toFixed(2))),
                });
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                commitSnapshot();
                updateLayerMask(selectedLayer.id, {
                  centerY: Math.min(1, Number((selectedLayer.mask.centerY + step).toFixed(2))),
                });
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                commitSnapshot();
                updateLayerMask(selectedLayer.id, {
                  centerY: Math.max(0, Number((selectedLayer.mask.centerY - step).toFixed(2))),
                });
              }
            }}
            onPointerDown={(e) => {
              e.stopPropagation();
              draggingMask.current = true;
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
              maskCommittedThisDrag.current = false;
            }}
            onPointerCancel={() => {
              draggingMask.current = false;
              maskCommittedThisDrag.current = false;
            }}
            style={{
              left: `${selectedLayer.mask.centerX * 100}%`,
              top: `${(1 - selectedLayer.mask.centerY) * 100}%`,
            }}
            title="Arraste ou use as setas para mover o centro da máscara"
            className="absolute z-20 -mt-4 -ml-4 flex h-8 w-8 cursor-move items-center justify-center rounded-full border-2 border-amber-400 bg-amber-500/30 shadow-[0_0_16px_rgba(245,158,11,0.7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <div className="h-2 w-2 rounded-full bg-white" />
          </div>
        )}

        {/* Accessible Split-Screen Divider Handle */}
        {splitCompareEnabled && !isComparingHold && (
          <>
            <span className="pointer-events-none absolute top-3 left-3 z-10 rounded bg-black/70 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-zinc-200 uppercase backdrop-blur-xs">
              Antes
            </span>
            <span className="pointer-events-none absolute right-3 bottom-3 z-10 rounded bg-amber-500/85 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-zinc-950 uppercase backdrop-blur-xs">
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
              style={
                splitAxis === 0
                  ? { left: `${splitComparePos * 100}%` }
                  : { top: `${splitComparePos * 100}%` }
              }
              className={
                splitAxis === 0
                  ? 'absolute inset-y-0 z-20 -ml-4 flex w-8 cursor-ew-resize items-center justify-center focus-visible:outline-none'
                  : 'absolute inset-x-0 z-20 -mt-4 flex h-8 cursor-ns-resize items-center justify-center focus-visible:outline-none'
              }
            >
              <div
                className={
                  splitAxis === 0
                    ? 'h-full w-0.5 bg-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.9)]'
                    : 'h-0.5 w-full bg-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.9)]'
                }
              />
              <div className="absolute flex h-8 w-8 items-center justify-center rounded-full border border-amber-300 bg-[#0a0a0d] text-[11px] font-bold text-amber-300 shadow-lg">
                {splitAxis === 0 ? '⇄' : '⇅'}
              </div>
            </div>
          </>
        )}

        {isComparingHold && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-black/80 px-3 py-1 text-[11px] font-semibold tracking-wider text-amber-300 uppercase backdrop-blur-sm">
            Original Intacto
          </div>
        )}
      </div>

      {/* Floating RGB Histogram Overlay */}
      {showHistogram && histogram && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-3 left-3 z-20 w-40 rounded-xl border border-white/10 bg-[#0d0d12]/90 p-2.5 backdrop-blur-md sm:w-44"
        >
          <div className="mb-1 flex items-center justify-between text-[10px] font-medium text-zinc-400">
            <span>HISTOGRAMA RGB</span>
            <span className="font-mono-num text-[9px] text-zinc-500">0–255</span>
          </div>
          <svg
            role="img"
            aria-label="Histograma RGB dos canais vermelho, verde, azul e luminância"
            viewBox="0 0 64 32"
            className="h-12 w-full overflow-visible"
            preserveAspectRatio="none"
          >
            <HistogramPath values={histogram.r} color="rgba(248,113,113,0.45)" />
            <HistogramPath values={histogram.g} color="rgba(74,222,128,0.45)" />
            <HistogramPath values={histogram.b} color="rgba(96,165,250,0.45)" />
            <HistogramPath values={histogram.luma} color="rgba(255,255,255,0.4)" stroke />
          </svg>
        </div>
      )}

      {/* Bottom-right Zoom Controls */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute right-3 bottom-3 z-20 flex items-center gap-0.5 rounded-lg border border-white/10 bg-[#0d0d12]/88 p-1 backdrop-blur-md"
      >
        <button
          type="button"
          onClick={() =>
            setZoom((z) => {
              const next = Math.max(0.5, Number((z / 1.25).toFixed(2)));
              if (next <= 1.02) setPan({ x: 0, y: 0 });
              return next;
            })
          }
          aria-label="Diminuir zoom"
          className="flex h-8 w-8 items-center justify-center rounded text-zinc-300 hover:bg-white/10 hover:text-white sm:h-7 sm:w-7"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={resetView}
          aria-label="Resetar zoom para 100%"
          className="font-mono-num min-w-[3rem] px-1 text-center text-[11px] text-zinc-300 hover:text-white"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(5, Number((z * 1.25).toFixed(2))))}
          aria-label="Aumentar zoom"
          className="flex h-8 w-8 items-center justify-center rounded text-zinc-300 hover:bg-white/10 hover:text-white sm:h-7 sm:w-7"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        {Math.abs(zoom - 1) > 0.02 && (
          <button
            type="button"
            onClick={resetView}
            aria-label="Ajustar à tela"
            className="flex h-8 w-8 items-center justify-center rounded text-zinc-400 hover:bg-white/10 hover:text-white sm:h-7 sm:w-7"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
  );
}

function HistogramPath({
  values,
  color,
  stroke = false,
}: {
  values: number[];
  color: string;
  stroke?: boolean;
}) {
  const pts = values.map((v, i) => `${i},${(32 - v * 30).toFixed(2)}`).join(' ');
  if (stroke) {
    return <polyline fill="none" stroke={color} strokeWidth="0.7" points={pts} />;
  }
  return <polygon fill={color} points={`0,32 ${pts} 63,32`} />;
}
