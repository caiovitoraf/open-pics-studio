import {
  Bookmark,
  Dices,
  Download,
  ImagePlus,
  Images,
  Redo2,
  RotateCcw,
  Undo2,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CanvasViewport } from './components/CanvasViewport';
import { ControlPanel } from './components/ControlPanel';
import { EffectDock } from './components/EffectDock';
import { ExportModal } from './components/ExportModal';
import { PresetModal } from './components/PresetModal';
import { toErrorDiffusionParams, toPixelSortParams } from './engine/cpuEffects';
import { clampProportional, computeCropGeometry } from './engine/cropMath';
import type { WorkerRequest, WorkerResponse } from './engine/effectWorker';
import {
  disposeImageSource,
  loadImageFile,
  loadSampleImage,
  SAMPLES,
  type LoadedImageSource,
} from './engine/ImageLoader';
import { parseCubeLut } from './engine/LutLoader';
import {
  deleteLutRecord,
  listStoredLuts,
  saveLutRecord,
  type StoredLutRecord,
} from './engine/lutStorage';
import { ThumbnailGenerator, type ThumbnailMap } from './engine/ThumbnailGenerator';
import {
  layerNeedsCpuWorker,
  WebGLRenderer,
  type HistogramData,
  type WorkerLayerOutput,
} from './engine/WebGLRenderer';
import { readRecipeFromCurrentUrl } from './store/recipeCodec';
import { MAX_LAYERS, useEditorStore } from './store/useEditorStore';

interface CachedCpuLayer {
  cacheKey: string;
  output: WorkerLayerOutput;
}

export function App() {
  const recipe = useEditorStore((s) => s.recipe);
  const soloLayerId = useEditorStore((s) => s.soloLayerId);
  const pastLen = useEditorStore((s) => s.past.length);
  const futureLen = useEditorStore((s) => s.future.length);
  const isComparingHold = useEditorStore((s) => s.isComparingHold);
  const splitCompareEnabled = useEditorStore((s) => s.splitCompareEnabled);
  const splitComparePos = useEditorStore((s) => s.splitComparePos);
  const splitAxis = useEditorStore((s) => s.splitAxis);
  const showHistogram = useEditorStore((s) => s.showHistogram);

  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const resetAll = useEditorStore((s) => s.resetAll);
  const randomizeCreative = useEditorStore((s) => s.randomizeCreative);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);
  const setPresetModalOpen = useEditorStore((s) => s.setPresetModalOpen);
  const addLutLayer = useEditorStore((s) => s.addLutLayer);
  const removeLayersByLutId = useEditorStore((s) => s.removeLayersByLutId);
  const applyRecipe = useEditorStore((s) => s.applyRecipe);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<WebGLRenderer | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const workerReqIdRef = useRef(0);
  const workerBusyRef = useRef(false);
  const workerPendingResolveRef = useRef<((resp: WorkerResponse | null) => void) | null>(null);
  const workerCacheRef = useRef(new Map<string, CachedCpuLayer>());
  const sampleLoadSeqRef = useRef(0);
  const histLastTimeRef = useRef(0);
  const thumbGenRef = useRef(new ThumbnailGenerator());
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [imageSource, setImageSource] = useState<LoadedImageSource | null>(null);
  const [sampleIndex, setSampleIndex] = useState(0);
  const [thumbnails, setThumbnails] = useState<ThumbnailMap>({});
  const [luts, setLuts] = useState<StoredLutRecord[]>([]);
  const [isWorkerBusy, setIsWorkerBusy] = useState(false);
  const [histogram, setHistogram] = useState<HistogramData | null>(null);
  const [supportsFloatFbo, setSupportsFloatFbo] = useState(false);
  const [renderNonce, setRenderNonce] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Hydrate persistent .cube LUT library from IndexedDB on startup
  useEffect(() => {
    let active = true;
    listStoredLuts()
      .then((saved) => {
        if (active && saved.length > 0) {
          setLuts(saved);
          rendererRef.current?.syncLuts(saved);
        }
      })
      .catch(() => {
        // ignore storage access errors
      });
    return () => {
      active = false;
    };
  }, []);

  // Apply recipe from URL hash if user scanned a PC <-> Phone QR code
  useEffect(() => {
    const fromUrl = readRecipeFromCurrentUrl();
    if (fromUrl) {
      applyRecipe(fromUrl);
      showToast('Receita carregada pelo link compartilhado!');
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, [applyRecipe, showToast]);

  // Initialize WebGL2 Renderer & Single Persistent Worker (with coalescing + clean error settlement)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = new WebGLRenderer(canvas, true);
    rendererRef.current = renderer;
    setSupportsFloatFbo(renderer.supportsFloatFbo);

    const worker = new Worker(new URL('./engine/effectWorker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      workerBusyRef.current = false;
      const resolve = workerPendingResolveRef.current;
      workerPendingResolveRef.current = null;
      if (resolve) {
        if (ev.data.error) {
          showToast(ev.data.error);
          resolve(null);
        } else {
          resolve(ev.data);
        }
      }
      // If a newer render was deferred while worker was busy, kick it now!
      if (ev.data.id !== workerReqIdRef.current) {
        setRenderNonce((n) => n + 1);
      }
    };
    worker.onerror = () => {
      workerBusyRef.current = false;
      const resolve = workerPendingResolveRef.current;
      workerPendingResolveRef.current = null;
      setIsWorkerBusy(false);
      showToast('Erro ao processar efeito na CPU.');
      resolve?.(null);
    };
    workerRef.current = worker;

    return () => {
      thumbGenRef.current.cancel();
      workerPendingResolveRef.current = null;
      workerBusyRef.current = false;
      worker.terminate();
      renderer.dispose(true);
      rendererRef.current = null;
    };
  }, [showToast]);

  useEffect(() => {
    rendererRef.current?.syncLuts(luts);
    setRenderNonce((n) => n + 1);
  }, [luts]);

  const installImageSource = useCallback((next: LoadedImageSource) => {
    setImageSource((prev) => {
      disposeImageSource(prev);
      return next;
    });
    workerCacheRef.current.clear();
    setThumbnails({});
    rendererRef.current?.uploadSourceImage(next.proxyBitmap);
    thumbGenRef.current.generateAll(next.thumbBitmap, (batch) => {
      setThumbnails((prev) => ({ ...prev, ...batch }));
    });
  }, []);

  // Load initial sample photo on startup with error handling
  useEffect(() => {
    let active = true;
    const seq = ++sampleLoadSeqRef.current;
    loadSampleImage(SAMPLES[0].id)
      .then((src) => {
        if (active && seq === sampleLoadSeqRef.current) installImageSource(src);
        else disposeImageSource(src);
      })
      .catch(() => {
        if (active) showToast('Não foi possível carregar a imagem de exemplo.');
      });
    return () => {
      active = false;
    };
  }, [installImageSource, showToast]);

  const handleFileLoad = useCallback(
    async (file: File) => {
      const seq = ++sampleLoadSeqRef.current;
      try {
        const src = await loadImageFile(file, file.name, 1600);
        if (seq !== sampleLoadSeqRef.current) {
          disposeImageSource(src);
          return;
        }
        installImageSource(src);
        showToast(`Foto carregada: ${src.meta.width}×${src.meta.height}px`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Erro ao abrir imagem.');
      }
    },
    [installImageSource, showToast]
  );

  const handleCycleSample = async () => {
    const nextIdx = (sampleIndex + 1) % SAMPLES.length;
    setSampleIndex(nextIdx);
    const s = SAMPLES[nextIdx];
    const seq = ++sampleLoadSeqRef.current;
    try {
      const src = await loadSampleImage(s.id);
      if (seq !== sampleLoadSeqRef.current) {
        disposeImageSource(src);
        return;
      }
      installImageSource(src);
      showToast(`Exemplo: ${s.name} (${s.subtitle})`);
    } catch {
      showToast('Erro ao gerar imagem de exemplo.');
    }
  };

  const handleImportLut = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseCubeLut(text, file.name);
      const record = await saveLutRecord(parsed);
      setLuts((prev) => [record, ...prev]);
      const added = addLutLayer(record.id, record.name, true);
      showToast(
        added
          ? `LUT 3D "${record.name}" (${record.size}³) salva e empilhada!`
          : `LUT salva na biblioteca (limite de ${MAX_LAYERS} camadas atingido).`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Arquivo .cube inválido.');
    }
  };

  const handleDeleteLut = async (id: string) => {
    await deleteLutRecord(id);
    removeLayersByLutId(id);
    setLuts((prev) => prev.filter((l) => l.id !== id));
    showToast('LUT removida da biblioteca local.');
  };

  // Global keyboard shortcuts (disabled while any modal <dialog> is open or editing inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      const el = e.target as HTMLElement | null;
      if (el?.isContentEditable) return;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      }
    };
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            handleFileLoad(file);
            break;
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, [undo, redo, handleFileLoad]);

  // Restore textures & force re-render if WebGL context is ever lost on mobile resume
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    renderer.setOnContextRestored(() => {
      if (imageSource) renderer.uploadSourceImage(imageSource.proxyBitmap);
      renderer.syncLuts(luts);
      setRenderNonce((n) => n + 1);
    });
  }, [imageSource, luts]);

  // Real-time GPU Ping-Pong + Coalesced, Leak-Free CPU Worker Render Loop
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer || !imageSource) return;

    // Prune stale CPU cache entries for deleted/replaced layers (eliminates ~4MB/layer RAM leak!)
    const liveIds = new Set(recipe.layers.map((l) => l.id));
    for (const key of workerCacheRef.current.keys()) {
      if (!liveIds.has(key)) workerCacheRef.current.delete(key);
    }

    const splitVal = isComparingHold ? 1.01 : splitCompareEnabled ? splitComparePos : -1;
    const isSoloMode = Boolean(soloLayerId);
    const activeLayers = isSoloMode
      ? recipe.layers.filter((l) => l.id === soloLayerId)
      : recipe.layers.filter((l) => l.enabled);
    const cpuLayers = activeLayers.filter((l) => layerNeedsCpuWorker(l, isSoloMode) !== null);

    const updateHistogramThrottled = () => {
      if (!showHistogram || !rendererRef.current) return;
      const now = performance.now();
      if (now - histLastTimeRef.current >= 95) {
        histLastTimeRef.current = now;
        setHistogram(rendererRef.current.computeHistogram());
      }
    };

    const currentRunId = ++workerReqIdRef.current;

    if (cpuLayers.length === 0) {
      setIsWorkerBusy(false);
      const raf = requestAnimationFrame(() => {
        if (currentRunId !== workerReqIdRef.current) return;
        renderer.render(recipe, {
          splitCompare: splitVal,
          splitAxis,
          soloLayerId,
        });
        updateHistogramThrottled();
      });
      return () => cancelAnimationFrame(raf);
    }

    const resolvedOutputs = new Map<string, WorkerLayerOutput>();
    const missingCpuLayers: typeof cpuLayers = [];

    for (const layer of cpuLayers) {
      const idx = activeLayers.findIndex((l) => l.id === layer.id);
      const upstreamSig = activeLayers.slice(0, idx);
      const cacheKey = JSON.stringify({
        imgId: imageSource.meta.id,
        crop: recipe.crop,
        pre: recipe.pre,
        upstream: upstreamSig,
        effectId: layer.effectId,
        params: layer.effectParams,
        luts: luts.map((l) => l.id),
      });
      const hit = workerCacheRef.current.get(layer.id);
      if (hit && hit.cacheKey === cacheKey) {
        resolvedOutputs.set(layer.id, hit.output);
      } else {
        missingCpuLayers.push(layer);
      }
    }

    if (missingCpuLayers.length === 0) {
      setIsWorkerBusy(false);
      const raf = requestAnimationFrame(() => {
        if (currentRunId !== workerReqIdRef.current) return;
        renderer.render(recipe, {
          splitCompare: splitVal,
          splitAxis,
          soloLayerId,
          workerOutputs: resolvedOutputs,
        });
        updateHistogramThrottled();
      });
      return () => cancelAnimationFrame(raf);
    }

    // Coalescing guard: if worker is currently executing an older job, wait for its onmessage to re-trigger renderNonce!
    if (workerBusyRef.current) {
      setIsWorkerBusy(true);
      return;
    }

    setIsWorkerBusy(true);
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const worker = workerRef.current;
      if (cancelled || !worker || !rendererRef.current || workerBusyRef.current) return;

      const geom = computeCropGeometry(
        imageSource.proxyBitmap.width,
        imageSource.proxyBitmap.height,
        recipe.crop
      );
      const cpuDims = clampProportional(geom.outWidth, geom.outHeight, 1000);

      for (const layer of cpuLayers) {
        if (cancelled || currentRunId !== workerReqIdRef.current) return;
        if (resolvedOutputs.has(layer.id)) continue;

        const kind = layerNeedsCpuWorker(layer, isSoloMode)!;
        const upstream = rendererRef.current.readUpstreamPixelsForLayer(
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
          imgId: imageSource.meta.id,
          crop: recipe.crop,
          pre: recipe.pre,
          upstream: activeLayers.slice(0, idx),
          effectId: layer.effectId,
          params: layer.effectParams,
          luts: luts.map((l) => l.id),
        });

        const resp = await new Promise<WorkerResponse | null>((resolve) => {
          workerBusyRef.current = true;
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
          worker.postMessage(req, [buf]);
        });

        if (cancelled || !resp || currentRunId !== workerReqIdRef.current) return;
        const output: WorkerLayerOutput = {
          data: new Uint8ClampedArray(resp.buffer),
          width: resp.width,
          height: resp.height,
          nearest: kind === 'error-diffusion',
        };
        workerCacheRef.current.set(layer.id, { cacheKey, output });
        resolvedOutputs.set(layer.id, output);
      }

      if (cancelled || currentRunId !== workerReqIdRef.current) return;
      setIsWorkerBusy(false);
      rendererRef.current?.render(recipe, {
        splitCompare: splitVal,
        splitAxis,
        soloLayerId,
        workerOutputs: resolvedOutputs,
      });
      updateHistogramThrottled();
    }, 35);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    recipe,
    soloLayerId,
    imageSource,
    luts,
    isComparingHold,
    splitCompareEnabled,
    splitComparePos,
    splitAxis,
    showHistogram,
    renderNonce,
  ]);

  useEffect(() => {
    if (showHistogram && rendererRef.current) {
      histLastTimeRef.current = performance.now();
      setHistogram(rendererRef.current.computeHistogram());
    }
  }, [showHistogram]);

  return (
    <div className="flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#0a0a0d] text-[#f3f3f6]">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/heic,image/avif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileLoad(f);
          e.target.value = '';
        }}
      />

      <header className="z-30 flex h-12 shrink-0 items-center justify-between gap-1.5 border-b border-white/10 bg-[#0d0d12]/95 px-2.5 backdrop-blur-xl sm:gap-2 sm:px-3">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <div className="flex items-center gap-2">
            <img src="/icon.svg" alt="" className="h-6 w-6 rounded-md" />
            <h1 className="hidden text-xs font-bold tracking-wider text-white uppercase md:block">
              OpenPics
            </h1>
          </div>

          <div className="hidden h-4 w-px bg-white/10 sm:block" />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/15 bg-white/[0.06] px-2.5 text-xs font-medium text-white transition hover:bg-white/12 sm:h-8"
          >
            <ImagePlus className="h-3.5 w-3.5 text-amber-400" />
            <span className="sm:hidden">Foto</span>
            <span className="hidden sm:inline">Abrir Foto</span>
          </button>

          <button
            type="button"
            onClick={handleCycleSample}
            title="Trocar imagem de exemplo"
            aria-label="Trocar imagem de exemplo"
            className="flex h-9 w-9 shrink-0 items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.02] text-xs text-zinc-400 transition hover:bg-white/10 hover:text-white sm:h-8 sm:w-auto sm:px-2"
          >
            <Images className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Exemplo</span>
          </button>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            disabled={pastLen === 0}
            onClick={undo}
            title="Desfazer (Ctrl+Z)"
            aria-label="Desfazer"
            className="flex h-9 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-zinc-300 transition hover:bg-white/10 disabled:opacity-30 sm:h-8"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={futureLen === 0}
            onClick={redo}
            title="Refazer (Ctrl+Shift+Z / Ctrl+Y)"
            aria-label="Refazer"
            className="flex h-9 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-zinc-300 transition hover:bg-white/10 disabled:opacity-30 sm:h-8"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={randomizeCreative}
            title="Explorar combinação aleatória (Filme + Efeito)"
            aria-label="Explorar combinação aleatória"
            className="flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-xs font-medium text-zinc-200 transition hover:border-amber-400/40 hover:bg-amber-500/10 hover:text-amber-200 sm:h-8 sm:px-2.5"
          >
            <Dices className="h-3.5 w-3.5 text-amber-400" />
            <span className="hidden md:inline">Explorar</span>
          </button>

          <button
            type="button"
            onClick={() => setPresetModalOpen(true)}
            title="Presets e Sincronização QR Code"
            aria-label="Presets e Sincronização QR Code"
            className="flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10 sm:h-8 sm:px-2.5"
          >
            <Bookmark className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Presets</span>
          </button>

          <button
            type="button"
            onClick={resetAll}
            title="Limpar todos os ajustes"
            aria-label="Limpar todos os ajustes"
            className="flex h-9 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-zinc-400 transition hover:bg-white/10 hover:text-white sm:h-8"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-500 px-2.5 text-xs font-semibold text-zinc-950 shadow-sm transition hover:bg-amber-400 sm:h-8 sm:px-3"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="sm:hidden">HD</span>
            <span className="hidden sm:inline">Exportar HD</span>
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <CanvasViewport
            canvasRef={canvasRef}
            imageMeta={imageSource?.meta ?? null}
            isWorkerBusy={isWorkerBusy}
            histogram={histogram}
            supportsFloatFbo={supportsFloatFbo}
            onFileDrop={handleFileLoad}
          />
          <EffectDock thumbnails={thumbnails} onToast={showToast} />
        </main>

        <ControlPanel
          luts={luts}
          onImportLutFile={handleImportLut}
          onDeleteLut={handleDeleteLut}
          onToast={showToast}
        />
      </div>

      <ExportModal imageSource={imageSource} luts={luts} onToast={showToast} />
      <PresetModal onToast={showToast} />

      {toast && (
        <div
          role="status"
          className="pointer-events-none fixed top-14 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-full border border-white/15 bg-[#15151d]/95 px-4 py-1.5 text-xs font-medium text-white shadow-xl backdrop-blur-md"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
export default App;
