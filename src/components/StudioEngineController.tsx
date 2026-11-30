import { useEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import { applyAtmosphereToRoot, resolveAtmosphere } from '../effects/atmosphere';
import { toErrorDiffusionParams, toPixelSortParams } from '../engine/cpuParams';
import { clampProportional, computeCropGeometry } from '../engine/cropMath';
import type { WorkerRequest, WorkerResponse } from '../engine/effectWorker';
import type { LoadedImageSource } from '../engine/ImageLoader';
import type { StoredLutRecord } from '../engine/lutStorage';
import {
  layerNeedsCpuWorker,
  WebGLRenderer,
  type HistogramData,
  type WorkerLayerOutput,
} from '../engine/WebGLRenderer';
import { getSelectedLayer, useEditorStore } from '../store/useEditorStore';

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

  const scheduleRenderRef = useRef<() => void>(() => {});

  // Keep refs updated
  imageSourceRef.current = imageSource;
  lutsRef.current = luts;

  // Apply dynamic Kino Flux atmosphere immediately & whenever uiAccent / active layer / pending preview changes
  useEffect(() => {
    const syncAtmosphere = () => {
      const s = useEditorStore.getState();
      const activeLayer = s.pendingLayer ?? getSelectedLayer(s.recipe.layers, s.selectedLayerId);
      const tokens = resolveAtmosphere(s.uiAccent, activeLayer);
      applyAtmosphereToRoot(tokens, s.uiAccent);
    };
    syncAtmosphere();
    return useEditorStore.subscribe((state, prev) => {
      if (
        state.uiAccent !== prev.uiAccent ||
        state.selectedLayerId !== prev.selectedLayerId ||
        state.pendingLayer !== prev.pendingLayer ||
        state.recipe.layers !== prev.recipe.layers
      ) {
        syncAtmosphere();
      }
    });
  }, []);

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
        renderer.uploadSourceImage(imageSourceRef.current.proxyBitmap);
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

    const runRender = () => {
      const r = rendererRef.current;
      const src = imageSourceRef.current;
      if (!r || !src || r.isContextLost()) return;

      const s = useEditorStore.getState();
      const {
        recipe: baseRecipe,
        pendingLayer,
        soloLayerId,
        isComparingHold,
        splitCompareEnabled,
        splitComparePos,
        splitAxis,
      } = s;
      const recipe = pendingLayer
        ? { ...baseRecipe, layers: [...baseRecipe.layers, pendingLayer] }
        : baseRecipe;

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
            r1.render(recipe, { splitCompare: splitVal, splitAxis, soloLayerId });
            flushCapture(
              () => r1.render(recipe, { splitCompare: -1, splitAxis, soloLayerId: null }),
              () => r1.render(recipe, { splitCompare: splitVal, splitAxis, soloLayerId }),
              splitVal >= 0 || Boolean(soloLayerId)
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
            });
            flushCapture(
              () =>
                r2.render(recipe, { splitCompare: -1, splitAxis, soloLayerId: null, workerOutputs: resolvedOutputs }),
              () => r2.render(recipe, { splitCompare: splitVal, splitAxis, soloLayerId, workerOutputs: resolvedOutputs }),
              splitVal >= 0 || Boolean(soloLayerId)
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

        const geom = computeCropGeometry(src.proxyBitmap.width, src.proxyBitmap.height, recipe.crop);
        const cpuDims = clampProportional(geom.outWidth, geom.outHeight, 1000);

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
            soloLayerId
          );
          if (!upstream) continue;

          const idx = activeLayers.findIndex((l) => l.id === layer.id);
          const cacheKey = JSON.stringify({
            imgId: jobImageId,
            crop: recipe.crop,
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
          });
          flushCapture(
            () => r3.render(recipe, { splitCompare: -1, splitAxis, soloLayerId: null, workerOutputs: resolvedOutputs }),
            () => r3.render(recipe, { splitCompare: splitVal, splitAxis, soloLayerId, workerOutputs: resolvedOutputs }),
            splitVal >= 0 || Boolean(soloLayerId)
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

    // Upload current image/LUTs if already available on mount
    if (imageSourceRef.current) {
      renderer.uploadSourceImage(imageSourceRef.current.proxyBitmap);
      renderer.syncLuts(lutsRef.current);
      runRender();
    }

    // Subscribe to render-relevant store fields directly (ZERO React tree re-renders!)
    const unsubscribe = useEditorStore.subscribe((state, prev) => {
      if (
        state.recipe !== prev.recipe ||
        state.pendingLayer !== prev.pendingLayer ||
        state.soloLayerId !== prev.soloLayerId ||
        state.isComparingHold !== prev.isComparingHold ||
        state.splitCompareEnabled !== prev.splitCompareEnabled ||
        state.splitComparePos !== prev.splitComparePos ||
        state.splitAxis !== prev.splitAxis ||
        state.showHistogram !== prev.showHistogram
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
      if (captureApiRef) captureApiRef.current = null;
      captureRequestRef.current?.(null);
      captureRequestRef.current = null;
      worker.terminate();
      workerRef.current = null;
      // Never call loseContext() on a persistent React-mounted <canvas> (breaks StrictMode remounts!)
      renderer.dispose(false);
      rendererRef.current = null;
    };
  }, [canvasRef, captureApiRef, onEngineError, onHistogramChange, onSupportsFloatChange, onWorkerBusyChange]);

  // Upload new source image & clear CPU cache when photo changes
  useEffect(() => {
    workerCacheRef.current.clear();
    if (!imageSource || !rendererRef.current) return;
    rendererRef.current.uploadSourceImage(imageSource.proxyBitmap);
    scheduleRenderRef.current();
  }, [imageSource]);

  // Sync LUTs when library changes
  useEffect(() => {
    if (!rendererRef.current) return;
    rendererRef.current.syncLuts(luts);
    scheduleRenderRef.current();
  }, [luts]);

  return null;
}
