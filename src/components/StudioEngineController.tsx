import { useEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import { toErrorDiffusionParams, toPixelSortParams } from '../engine/cpuParams';
import { clampProportional, computeCropGeometry } from '../engine/cropMath';
import type { WorkerRequest, WorkerResponse } from '../engine/effectWorker';
import {
  decodeSourceBitmapForExport,
  type LoadedImageSource,
} from '../engine/ImageLoader';
import { getSafeCanvasMaxArea, isMobileDevice } from '../engine/iosDiagnostics';
import type { StoredLutRecord } from '../engine/lutStorage';
import {
  layerNeedsCpuWorker,
  WebGLRenderer,
  type HistogramData,
  type WorkerLayerOutput,
} from '../engine/WebGLRenderer';
import { useEditorStore } from '../store/useEditorStore';

interface CachedCpuLayer {
  cacheKey: string;
  output: WorkerLayerOutput;
}

interface StudioEngineControllerProps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  imageSource: LoadedImageSource | null;
  luts: StoredLutRecord[];
  onSupportsFloatChange: (supports: boolean) => void;
  onWorkerBusyChange: (busy: boolean) => void;
  onHistogramChange: (data: HistogramData | null) => void;
  onEngineError: (error: string | null) => void;
  /**
   * Filled by the controller: request a small JPEG of the EDITED frame (as rendered on screen,
   * without split/compare/solo). Used by the export frame preview.
   */
  captureApiRef?: MutableRefObject<((cb: (dataUrl: string | null) => void) => void) | null>;
  /**
   * Filled by the controller: samples a 5×5 average `[r, g, b]` in `0..1` from the uploaded
   * source image at normalized output UV (`uvX` 0..1 left-to-right, `uvY` 0..1 bottom-to-top).
   */
  sampleRgbApiRef?: MutableRefObject<((uvX: number, uvY: number) => [number, number, number] | null) | null>;
}

/** Longest edge, in px, of captured preview frames. */
const CAPTURE_MAX_EDGE = 480;

/**
 * Isolated WebGL2 + Web Worker + Chameleon Atmosphere controller.
 * Subscribes directly to Zustand outside React's render cycle so 60fps slider scrubs
 * never trigger full <App> tree re-renders.
 */
export function StudioEngineController({
  canvasRef,
  imageSource,
  luts,
  onSupportsFloatChange,
  onWorkerBusyChange,
  onHistogramChange,
  onEngineError,
  captureApiRef,
  sampleRgbApiRef,
}: StudioEngineControllerProps) {
  const captureRequestRef = useRef<((dataUrl: string | null) => void) | null>(null);
  const rendererRef = useRef<WebGLRenderer | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const workerReqIdRef = useRef(0);
  const workerLastPostedIdRef = useRef(0);
  const workerBusyRef = useRef(false);
  const workerPendingResolveRef = useRef<((resp: WorkerResponse | null) => void) | null>(null);
  const workerCacheRef = useRef(new Map<string, CachedCpuLayer>());
  const imageSourceRef = useRef<LoadedImageSource | null>(imageSource);
  const lutsRef = useRef<StoredLutRecord[]>(luts);

  const histLastTimeRef = useRef(0);
  const histTrailingTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const cpuTimerRef = useRef<number | null>(null);

  const hiResTimerRef = useRef<number | null>(null);
  const hiResDecodeTokenRef = useRef(0);
  const hiResBitmapRef = useRef<{ imgId: string; bitmap: ImageBitmap } | null>(null);

  const scheduleRenderRef = useRef<() => void>(() => {});
  const syncHighZoomRef = useRef<(zoom: number) => void>(() => {});

  // Keep refs updated
  imageSourceRef.current = imageSource;
  lutsRef.current = luts;

  // Initialize WebGL2 (preserveDrawingBuffer: false for fast mobile TBDR) + CPU Worker
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer(canvas, false);
      rendererRef.current = renderer;
      onSupportsFloatChange(renderer.supportsFloatFbo);
      onEngineError(null);
    } catch (err) {
      onEngineError(
        err instanceof Error
          ? err.message
          : 'WebGL2 não pôde ser inicializado neste dispositivo.'
      );
      return;
    }

    renderer.setOnContextRestored(() => {
      onSupportsFloatChange(renderer.supportsFloatFbo);
      if (imageSourceRef.current) {
        const hi = hiResBitmapRef.current;
        const activeBmp =
          hi && hi.imgId === imageSourceRef.current.meta.id
            ? hi.bitmap
            : imageSourceRef.current.proxyBitmap;
        renderer.uploadSourceImage(activeBmp);
      }
      renderer.syncLuts(lutsRef.current);
      onEngineError(null);
      scheduleRenderRef.current();
    });

    const worker = new Worker(new URL('../engine/effectWorker.ts', import.meta.url), {
      type: 'module',
    });
    const resetWorker = () => {
      workerBusyRef.current = false;
      const resolve = workerPendingResolveRef.current;
      workerPendingResolveRef.current = null;
      onWorkerBusyChange(false);
      resolve?.(null);
    };
    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      workerBusyRef.current = false;
      const resolve = workerPendingResolveRef.current;
      workerPendingResolveRef.current = null;
      if (e.data.error) {
        onWorkerBusyChange(false);
        resolve?.(null);
      } else {
        resolve?.(e.data);
      }
      if (workerReqIdRef.current > workerLastPostedIdRef.current) {
        scheduleRenderRef.current();
      }
    };
    worker.onerror = resetWorker;
    worker.onmessageerror = resetWorker;
    workerRef.current = worker;

    const computeHistNow = () => {
      if (!useEditorStore.getState().showHistogram) return;
      if (!rendererRef.current || rendererRef.current.isContextLost()) return;
      histLastTimeRef.current = performance.now();
      onHistogramChange(rendererRef.current.computeHistogram());
    };

    const scheduleHistogram = () => {
      if (!useEditorStore.getState().showHistogram) return;
      if (histTrailingTimerRef.current !== null) {
        window.clearTimeout(histTrailingTimerRef.current);
        histTrailingTimerRef.current = null;
      }
      const now = performance.now();
      if (now - histLastTimeRef.current >= 95) {
        // Compute synchronously right after WebGL draw while drawing buffer is valid!
        computeHistNow();
      } else {
        // Guarantee trailing-edge update once slider scrubbing settles
        histTrailingTimerRef.current = window.setTimeout(() => {
          histTrailingTimerRef.current = null;
          scheduleRenderRef.current();
        }, 120);
      }
    };

    /**
     * Runs right after a successful on-screen render, while the drawing buffer is still valid
     * (preserveDrawingBuffer is false). If split/compare/solo is active, re-render the plain edit
     * for the capture and then restore the on-screen view.
     */
    const flushCapture = (
      renderPlain: () => void,
      restore: () => void,
      needsPlainRender: boolean
    ) => {
      const cb = captureRequestRef.current;
      if (!cb) return;
      captureRequestRef.current = null;
      const canvas = canvasRef.current;
      if (!canvas || canvas.width === 0 || canvas.height === 0) {
        cb(null);
        return;
      }
      try {
        if (needsPlainRender) renderPlain();
        const scale = Math.min(1, CAPTURE_MAX_EDGE / Math.max(canvas.width, canvas.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(canvas.width * scale));
        c.height = Math.max(1, Math.round(canvas.height * scale));
        const ctx = c.getContext('2d');
        if (!ctx) throw new Error('2d context unavailable');
        ctx.drawImage(canvas, 0, 0, c.width, c.height);
        const url = c.toDataURL('image/jpeg', 0.85);
        c.width = 0;
        c.height = 0;
        if (needsPlainRender) restore();
        cb(url);
      } catch {
        cb(null);
      }
    };

    const releaseHiResBitmap = (reuploadProxy: boolean) => {
      if (hiResTimerRef.current !== null) {
        window.clearTimeout(hiResTimerRef.current);
        hiResTimerRef.current = null;
      }
      hiResDecodeTokenRef.current++;
      if (hiResBitmapRef.current) {
        try {
          hiResBitmapRef.current.bitmap.close();
        } catch {
          // ignore
        }
        hiResBitmapRef.current = null;
        if (
          reuploadProxy &&
          rendererRef.current &&
          imageSourceRef.current &&
          !rendererRef.current.isContextLost()
        ) {
          rendererRef.current.uploadSourceImage(imageSourceRef.current.proxyBitmap);
          workerCacheRef.current.clear();
          scheduleRenderRef.current();
        }
      }
    };

    const syncHighZoomProxy = (zoom: number) => {
      const src = imageSourceRef.current;
      const r = rendererRef.current;
      if (!src || !r || r.isContextLost()) return;

      if (zoom <= 1.4) {
        releaseHiResBitmap(true);
        return;
      }
      if (zoom <= 1.8) {
        if (hiResTimerRef.current !== null) {
          window.clearTimeout(hiResTimerRef.current);
          hiResTimerRef.current = null;
        }
        return;
      }

      if (hiResBitmapRef.current?.imgId === src.meta.id) return;
      const srcBlob = src.sourceBlob ?? (src as { file?: Blob | null }).file ?? null;
      if (!srcBlob) return;

      const proxyMax = Math.max(src.proxyBitmap.width, src.proxyBitmap.height);
      const origMax = Math.max(src.meta.width, src.meta.height);
      const ios = isMobileDevice();
      const targetMaxEdge = ios
        ? Math.min(2048, r.maxTextureSize)
        : Math.min(3200, r.maxTextureSize);
      if (origMax <= proxyMax || targetMaxEdge <= proxyMax) return;

      if (hiResTimerRef.current !== null) {
        window.clearTimeout(hiResTimerRef.current);
      }
      const reqImgId = src.meta.id;
      const token = ++hiResDecodeTokenRef.current;
      hiResTimerRef.current = window.setTimeout(async () => {
        hiResTimerRef.current = null;
        const curSrc = imageSourceRef.current;
        const curRenderer = rendererRef.current;
        if (
          !curSrc ||
          !curRenderer ||
          curRenderer.isContextLost() ||
          curSrc.meta.id !== reqImgId ||
          token !== hiResDecodeTokenRef.current ||
          useEditorStore.getState().stageZoom <= 1.4
        ) {
          return;
        }
        try {
          const maxArea = ios ? getSafeCanvasMaxArea() : Number.POSITIVE_INFINITY;
          const { bitmap, shouldClose } = await decodeSourceBitmapForExport(
            { sourceBlob: srcBlob, meta: curSrc.meta },
            targetMaxEdge,
            maxArea
          );
          const stillValid =
            rendererRef.current &&
            !rendererRef.current.isContextLost() &&
            imageSourceRef.current?.meta.id === reqImgId &&
            token === hiResDecodeTokenRef.current &&
            useEditorStore.getState().stageZoom > 1.4;
          if (!stillValid) {
            if (shouldClose) {
              try {
                bitmap.close();
              } catch {
                // ignore
              }
            }
            return;
          }
          if (hiResBitmapRef.current) {
            try {
              hiResBitmapRef.current.bitmap.close();
            } catch {
              // ignore
            }
            hiResBitmapRef.current = null;
          }
          if (shouldClose) {
            hiResBitmapRef.current = { imgId: reqImgId, bitmap };
          }
          rendererRef.current!.uploadSourceImage(bitmap);
          workerCacheRef.current.clear();
          scheduleRenderRef.current();
        } catch {
          // Keep standard 1600px proxy if on-demand high-zoom decode fails
        }
      }, 220);
    };
    syncHighZoomRef.current = syncHighZoomProxy;

    const runRender = () => {
      const r = rendererRef.current;
      const src = imageSourceRef.current;
      if (!r || !src || r.isContextLost()) return;

      const s = useEditorStore.getState();
      const {
        recipe,
        soloLayerId,
        isComparingHold,
        splitCompareEnabled,
        splitComparePos,
        splitAxis,
        editorTab,
      } = s;
      const cropPreviewMode = editorTab === 'crop';

      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (cpuTimerRef.current !== null) {
        window.clearTimeout(cpuTimerRef.current);
        cpuTimerRef.current = null;
      }

      const splitVal = isComparingHold ? 1.0 : splitCompareEnabled ? splitComparePos : -1;
      const isSoloMode = Boolean(soloLayerId);
      const activeLayers = soloLayerId
        ? recipe.layers.filter((l) => l.id === soloLayerId)
        : recipe.layers.filter((l) => l.enabled);

      const cpuLayers = activeLayers.filter((l) => layerNeedsCpuWorker(l, isSoloMode) !== null);
      const currentRunId = ++workerReqIdRef.current;

      if (cpuLayers.length === 0) {
        onWorkerBusyChange(false);
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = null;
          if (currentRunId !== workerReqIdRef.current || !rendererRef.current) return;
          try {
            const r1 = rendererRef.current;
            r1.render(recipe, { splitCompare: splitVal, splitAxis, soloLayerId, cropPreviewMode });
            flushCapture(
              () =>
                r1.render(recipe, {
                  splitCompare: -1,
                  splitAxis,
                  soloLayerId: null,
                  cropPreviewMode: false,
                }),
              () =>
                r1.render(recipe, {
                  splitCompare: splitVal,
                  splitAxis,
                  soloLayerId,
                  cropPreviewMode,
                }),
              splitVal >= 0 || Boolean(soloLayerId) || cropPreviewMode
            );
            scheduleHistogram();
          } catch (err) {
            onEngineError(err instanceof Error ? err.message : 'Erro ao renderizar frame WebGL2.');
          }
        });
        return;
      }

      const currentLuts = lutsRef.current;
      const resolvedOutputs = new Map<string, WorkerLayerOutput>();
      const missingCpuLayers: typeof cpuLayers = [];

      for (const layer of cpuLayers) {
        const idx = activeLayers.findIndex((l) => l.id === layer.id);
        const cacheKey = JSON.stringify({
          imgId: src.meta.id,
          crop: recipe.crop,
          cropPreviewMode,
          pre: recipe.pre,
          upstream: activeLayers.slice(0, idx),
          effectId: layer.effectId,
          params: layer.effectParams,
          luts: currentLuts.map((l) => l.id),
        });
        const hit = workerCacheRef.current.get(layer.id);
        if (hit && hit.cacheKey === cacheKey) {
          resolvedOutputs.set(layer.id, hit.output);
        } else {
          missingCpuLayers.push(layer);
        }
      }

      if (missingCpuLayers.length === 0) {
        onWorkerBusyChange(false);
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = null;
          if (currentRunId !== workerReqIdRef.current || !rendererRef.current) return;
          try {
            const r2 = rendererRef.current;
            r2.render(recipe, {
              splitCompare: splitVal,
              splitAxis,
              soloLayerId,
              workerOutputs: resolvedOutputs,
              cropPreviewMode,
            });
            flushCapture(
              () =>
                r2.render(recipe, {
                  splitCompare: -1,
                  splitAxis,
                  soloLayerId: null,
                  workerOutputs: resolvedOutputs,
                  cropPreviewMode: false,
                }),
              () =>
                r2.render(recipe, {
                  splitCompare: splitVal,
                  splitAxis,
                  soloLayerId,
                  workerOutputs: resolvedOutputs,
                  cropPreviewMode,
                }),
              splitVal >= 0 || Boolean(soloLayerId) || cropPreviewMode
            );
            scheduleHistogram();
          } catch (err) {
            onEngineError(err instanceof Error ? err.message : 'Erro ao renderizar frame WebGL2.');
          }
        });
        return;
      }

      if (workerBusyRef.current) {
        onWorkerBusyChange(true);
        return;
      }

      onWorkerBusyChange(true);
      const jobImageId = src.meta.id;
      cpuTimerRef.current = window.setTimeout(async () => {
        cpuTimerRef.current = null;
        const wk = workerRef.current;
        const rend = rendererRef.current;
        if (!wk || !rend || workerBusyRef.current || currentRunId !== workerReqIdRef.current) return;

        const activeBmp =
          hiResBitmapRef.current?.imgId === src.meta.id
            ? hiResBitmapRef.current.bitmap
            : src.proxyBitmap;
        let cpuBaseW: number;
        let cpuBaseH: number;
        if (cropPreviewMode) {
          const turns = ((recipe.crop.quarterTurns % 4) + 4) % 4;
          const swapped = turns % 2 === 1;
          cpuBaseW = swapped ? activeBmp.height : activeBmp.width;
          cpuBaseH = swapped ? activeBmp.width : activeBmp.height;
        } else {
          const geom = computeCropGeometry(activeBmp.width, activeBmp.height, recipe.crop);
          cpuBaseW = geom.outWidth;
          cpuBaseH = geom.outHeight;
        }
        const cpuDims = clampProportional(cpuBaseW, cpuBaseH, 1000);

        for (const layer of cpuLayers) {
          if (currentRunId !== workerReqIdRef.current) return;
          if (resolvedOutputs.has(layer.id)) continue;

          const kind = layerNeedsCpuWorker(layer, isSoloMode)!;
          const upstream = rend.readUpstreamPixelsForLayer(
            recipe,
            layer.id,
            cpuDims.width,
            cpuDims.height,
            resolvedOutputs,
            soloLayerId,
            cropPreviewMode
          );
          if (!upstream) continue;

          const idx = activeLayers.findIndex((l) => l.id === layer.id);
          const cacheKey = JSON.stringify({
            imgId: jobImageId,
            crop: recipe.crop,
            cropPreviewMode,
            pre: recipe.pre,
            upstream: activeLayers.slice(0, idx),
            effectId: layer.effectId,
            params: layer.effectParams,
            luts: lutsRef.current.map((l) => l.id),
          });

          const resp = await new Promise<WorkerResponse | null>((resolve) => {
            workerBusyRef.current = true;
            workerLastPostedIdRef.current = currentRunId;
            workerPendingResolveRef.current = resolve;
            const buf = upstream.data.buffer as ArrayBuffer;
            const req: WorkerRequest =
              kind === 'pixel-sort'
                ? {
                    id: currentRunId,
                    kind: 'pixel-sort',
                    width: upstream.width,
                    height: upstream.height,
                    resScale: upstream.resScale,
                    buffer: buf,
                    params: toPixelSortParams(layer.effectParams),
                  }
                : {
                    id: currentRunId,
                    kind: 'error-diffusion',
                    width: upstream.width,
                    height: upstream.height,
                    resScale: upstream.resScale,
                    buffer: buf,
                    params: toErrorDiffusionParams(layer.effectParams),
                  };
            try {
              wk.postMessage(req, [buf]);
            } catch {
              resetWorker();
              resolve(null);
            }
          });

          if (!resp) {
            onWorkerBusyChange(false);
            return;
          }

          // Guard: only store CPU cache if the same photo is still loaded!
          const output: WorkerLayerOutput = {
            data: new Uint8ClampedArray(resp.buffer),
            width: resp.width,
            height: resp.height,
            nearest: kind === 'error-diffusion',
          };
          if (imageSourceRef.current?.meta.id === jobImageId) {
            workerCacheRef.current.set(layer.id, { cacheKey, output });
          }
          resolvedOutputs.set(layer.id, output);

          if (currentRunId !== workerReqIdRef.current) return;
        }

        if (currentRunId !== workerReqIdRef.current || !rendererRef.current) return;
        onWorkerBusyChange(false);
        try {
          const r3 = rendererRef.current;
          r3.render(recipe, {
            splitCompare: splitVal,
            splitAxis,
            soloLayerId,
            workerOutputs: resolvedOutputs,
            cropPreviewMode,
          });
          flushCapture(
            () =>
              r3.render(recipe, {
                splitCompare: -1,
                splitAxis,
                soloLayerId: null,
                workerOutputs: resolvedOutputs,
                cropPreviewMode: false,
              }),
            () =>
              r3.render(recipe, {
                splitCompare: splitVal,
                splitAxis,
                soloLayerId,
                workerOutputs: resolvedOutputs,
                cropPreviewMode,
              }),
            splitVal >= 0 || Boolean(soloLayerId) || cropPreviewMode
          );
          scheduleHistogram();
        } catch (err) {
          onEngineError(err instanceof Error ? err.message : 'Erro ao renderizar frame WebGL2.');
        }
      }, 35);
    };

    scheduleRenderRef.current = runRender;
    if (captureApiRef) {
      captureApiRef.current = (cb) => {
        // Only one pending capture at a time; a newer request supersedes an older one.
        captureRequestRef.current?.(null);
        captureRequestRef.current = cb;
        runRender();
      };
    }
    if (sampleRgbApiRef) {
      sampleRgbApiRef.current = (uvX, uvY) => {
        const r = rendererRef.current;
        if (!r || r.isContextLost()) return null;
        return r.sampleSourceRgbAt(uvX, uvY);
      };
    }

    // Upload current image/LUTs if already available on mount
    if (imageSourceRef.current) {
      renderer.uploadSourceImage(imageSourceRef.current.proxyBitmap);
      renderer.syncLuts(lutsRef.current);
      runRender();
      syncHighZoomProxy(useEditorStore.getState().stageZoom);
    }

    // Subscribe to render-relevant store fields directly (ZERO React tree re-renders!)
    const unsubscribe = useEditorStore.subscribe((state, prev) => {
      if (state.stageZoom !== prev.stageZoom) {
        syncHighZoomProxy(state.stageZoom);
      }
      if (
        state.recipe !== prev.recipe ||
        state.soloLayerId !== prev.soloLayerId ||
        state.isComparingHold !== prev.isComparingHold ||
        state.splitCompareEnabled !== prev.splitCompareEnabled ||
        state.splitComparePos !== prev.splitComparePos ||
        state.splitAxis !== prev.splitAxis ||
        state.showHistogram !== prev.showHistogram ||
        state.editorTab !== prev.editorTab
      ) {
        if (state.showHistogram !== prev.showHistogram && !state.showHistogram) {
          onHistogramChange(null);
        }
        runRender();
      }
    });

    return () => {
      unsubscribe();
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (cpuTimerRef.current !== null) window.clearTimeout(cpuTimerRef.current);
      if (histTrailingTimerRef.current !== null) window.clearTimeout(histTrailingTimerRef.current);
      releaseHiResBitmap(false);
      syncHighZoomRef.current = () => {};
      if (captureApiRef) captureApiRef.current = null;
      if (sampleRgbApiRef) sampleRgbApiRef.current = null;
      captureRequestRef.current?.(null);
      captureRequestRef.current = null;
      worker.terminate();
      workerRef.current = null;
      // Never call loseContext() on a persistent React-mounted <canvas> (breaks StrictMode remounts!)
      renderer.dispose(false);
      rendererRef.current = null;
    };
  }, [
    canvasRef,
    captureApiRef,
    onEngineError,
    onHistogramChange,
    onSupportsFloatChange,
    onWorkerBusyChange,
    sampleRgbApiRef,
  ]);

  // Upload new source image & clear CPU cache when photo changes
  useEffect(() => {
    workerCacheRef.current.clear();
    if (hiResTimerRef.current !== null) {
      window.clearTimeout(hiResTimerRef.current);
      hiResTimerRef.current = null;
    }
    hiResDecodeTokenRef.current++;
    if (hiResBitmapRef.current) {
      try {
        hiResBitmapRef.current.bitmap.close();
      } catch {
        // ignore
      }
      hiResBitmapRef.current = null;
    }
    if (!imageSource || !rendererRef.current) return;
    rendererRef.current.uploadSourceImage(imageSource.proxyBitmap);
    scheduleRenderRef.current();
    syncHighZoomRef.current(useEditorStore.getState().stageZoom);
  }, [imageSource]);

  // Sync LUTs when library changes
  useEffect(() => {
    if (!rendererRef.current) return;
    rendererRef.current.syncLuts(luts);
    scheduleRenderRef.current();
  }, [luts]);

  return null;
}
