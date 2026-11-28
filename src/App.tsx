import {
  ArrowUpRight,
  Bookmark,
  Dices,
  ImagePlus,
  Images,
  MoreHorizontal,
  Redo2,
  RotateCcw,
  Undo2,
  X,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { CanvasViewport } from './components/CanvasViewport';
import { ControlPanel } from './components/ControlPanel';
import { EffectDock } from './components/EffectDock';
import { MobileGridDeck } from './components/MobileGridDeck';
import { toErrorDiffusionParams, toPixelSortParams } from './engine/cpuEffects';

const ExportModal = lazy(() => import('./components/ExportModal'));
const PresetModal = lazy(() => import('./components/PresetModal'));

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return isDesktop;
}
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
import { MAX_LAYERS, UI_ACCENTS, useEditorStore } from './store/useEditorStore';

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
  const uiAccent = useEditorStore((s) => s.uiAccent);
  const exportModalOpen = useEditorStore((s) => s.exportModalOpen);
  const presetModalOpen = useEditorStore((s) => s.presetModalOpen);
  const isDesktop = useIsDesktop();

  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const resetAll = useEditorStore((s) => s.resetAll);
  const randomizeCreative = useEditorStore((s) => s.randomizeCreative);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);
  const setPresetModalOpen = useEditorStore((s) => s.setPresetModalOpen);
  const addLutLayer = useEditorStore((s) => s.addLutLayer);
  const removeLayersByLutId = useEditorStore((s) => s.removeLayersByLutId);
  const applyRecipe = useEditorStore((s) => s.applyRecipe);
  const setUiAccent = useEditorStore((s) => s.setUiAccent);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<WebGLRenderer | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const workerReqIdRef = useRef(0);
  const workerLastPostedIdRef = useRef(0);
  const workerBusyRef = useRef(false);
  const workerPendingResolveRef = useRef<((resp: WorkerResponse | null) => void) | null>(null);
  const workerCacheRef = useRef(new Map<string, CachedCpuLayer>());
  const sampleLoadSeqRef = useRef(0);
  const histLastTimeRef = useRef(0);
  const thumbGenRef = useRef(new ThumbnailGenerator());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const headerRef = useRef<HTMLElement>(null);

  const [imageSource, setImageSource] = useState<LoadedImageSource | null>(null);
  const [sampleIndex, setSampleIndex] = useState(0);
  const [thumbnails, setThumbnails] = useState<ThumbnailMap>({});
  const [luts, setLuts] = useState<StoredLutRecord[]>([]);
  const [isWorkerBusy, setIsWorkerBusy] = useState(false);
  const [histogram, setHistogram] = useState<HistogramData | null>(null);
  const [supportsFloatFbo, setSupportsFloatFbo] = useState(false);
  const [renderNonce, setRenderNonce] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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

  // Apply recipe from URL hash on mount AND on hashchange (PC <-> Phone QR sync)
  useEffect(() => {
    const syncFromHash = () => {
      const { found, recipe: fromUrl } = readRecipeFromCurrentUrl();
      if (!found) return;
      if (fromUrl) {
        applyRecipe(fromUrl);
        showToast('Receita carregada pelo link compartilhado.');
      } else {
        showToast('Link de receita inválido ou corrompido.');
      }
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, [applyRecipe, showToast]);

  // Dismiss mobile overflow menu when clicking outside header
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [mobileMenuOpen]);

  // Initialize WebGL2 Renderer & Single Persistent Worker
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
      if (ev.data.error) {
        setIsWorkerBusy(false);
        showToast(ev.data.error);
        resolve?.(null);
        return;
      }
      resolve?.(ev.data);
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
      if (workerLastPostedIdRef.current !== workerReqIdRef.current) {
        setRenderNonce((n) => n + 1);
      }
    };
    workerRef.current = worker;

    return () => {
      thumbGenRef.current.dispose();
      workerPendingResolveRef.current = null;
      workerBusyRef.current = false;
      worker.terminate();
      // Pass false so React StrictMode / Vite HMR remounts on the same <canvas> keep a live WebGL2 context
      renderer.dispose(false);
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

  // Load initial sample photo on startup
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
          ? record.persisted === false
            ? `LUT "${record.name}" empilhada (apenas nesta sessão — armazenamento local bloqueado).`
            : `LUT 3D "${record.name}" (${record.size}³) salva e empilhada.`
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

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mobileMenuOpen) {
        setMobileMenuOpen(false);
        return;
      }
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
      if (document.querySelector('dialog[open]')) return;
      const el = e.target as HTMLElement | null;
      if (el?.isContentEditable || el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA') return;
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
  }, [undo, redo, handleFileLoad, mobileMenuOpen]);

  // Restore WebGL textures on mobile resume
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    renderer.setOnContextRestored(() => {
      if (imageSource) renderer.uploadSourceImage(imageSource.proxyBitmap);
      renderer.syncLuts(luts);
      setRenderNonce((n) => n + 1);
    });
  }, [imageSource, luts]);

  // Real-time GPU Ping-Pong + Coalesced CPU Worker Render Loop
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer || !imageSource) return;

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
        setSupportsFloatFbo((prev) =>
          prev === renderer.supportsFloatFbo ? prev : renderer.supportsFloatFbo
        );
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
            worker.postMessage(req, [buf]);
          } catch {
            workerBusyRef.current = false;
            workerPendingResolveRef.current = null;
            setIsWorkerBusy(false);
            resolve(null);
          }
        });

        if (!resp) {
          setIsWorkerBusy(false);
          return;
        }
        // Always cache valid completed CPU outputs BEFORE checking cancellation/newer viewport runs
        // (e.g., dragging split-compare curtain while worker finishes will hit cache immediately!)
        const output: WorkerLayerOutput = {
          data: new Uint8ClampedArray(resp.buffer),
          width: resp.width,
          height: resp.height,
          nearest: kind === 'error-diffusion',
        };
        workerCacheRef.current.set(layer.id, { cacheKey, output });
        resolvedOutputs.set(layer.id, output);

        if (cancelled || currentRunId !== workerReqIdRef.current) return;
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
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[var(--surface-0)] text-[var(--ink-1)]">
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

      {/* ─── TOP INSTRUMENT BAR (44px, flat 1px hairline) ─── */}
      <header
        ref={headerRef}
        className="pt-safe z-30 shrink-0 border-b border-[var(--border-strong)] bg-[var(--surface-0)]"
      >
        <div className="flex h-11 items-center justify-between gap-2 px-2.5 sm:px-3">
          {/* Left: Brand Lockup + Open Photo */}
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex shrink-0 items-center gap-1.5">
              <img src="/icon.svg" alt="" className="h-5 w-5" />
              <h1 className="font-mono-num text-[11px] font-bold tracking-[0.14em] text-[var(--ink-1)] uppercase">
                OPENPICS <span className="text-[var(--accent)]">┼</span>
              </h1>
            </div>

            <div className="hidden h-4 w-px bg-[var(--border-strong)] sm:block" />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="font-mono-num flex h-9 shrink-0 items-center gap-1.5 rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-1)] px-2.5 text-[11px] font-semibold tracking-wider text-[var(--ink-1)] uppercase transition hover:border-[var(--ink-2)] hover:bg-[var(--surface-2)] lg:h-8"
            >
              <ImagePlus className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span className="sm:hidden">FOTO</span>
              <span className="hidden sm:inline">ABRIR FOTO</span>
            </button>

            <button
              type="button"
              onClick={handleCycleSample}
              title="Trocar imagem de exemplo"
              aria-label="Trocar imagem de exemplo"
              className="font-mono-num hidden h-8 shrink-0 items-center gap-1.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--surface-1)] px-2.5 text-[10px] font-medium tracking-wider text-[var(--ink-2)] uppercase transition hover:border-[var(--border-strong)] hover:text-[var(--ink-1)] lg:flex"
            >
              <Images className="h-3.5 w-3.5" aria-hidden="true" />
              <span>EXEMPLO</span>
            </button>
          </div>

          {/* Right: Clean Mobile 3-action group / Full Desktop Console Bar */}
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={pastLen === 0}
              onClick={undo}
              title="Desfazer (Ctrl+Z)"
              aria-label="Desfazer"
              className="flex h-9 w-9 items-center justify-center rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-1)] text-[var(--ink-2)] transition hover:text-[var(--ink-1)] disabled:opacity-30 lg:h-8 lg:w-8"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={futureLen === 0}
              onClick={redo}
              title="Refazer (Ctrl+Shift+Z)"
              aria-label="Refazer"
              className="hidden h-8 w-8 items-center justify-center rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-1)] text-[var(--ink-2)] transition hover:text-[var(--ink-1)] disabled:opacity-30 lg:flex"
            >
              <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            {/* Desktop secondary actions */}
            <button
              type="button"
              onClick={randomizeCreative}
              title="Explorar combinação aleatória (Filme + Efeito)"
              aria-label="Explorar combinação aleatória"
              className="font-mono-num hidden h-8 items-center gap-1.5 rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-1)] px-2.5 text-[10px] font-semibold tracking-wider text-[var(--ink-1)] uppercase transition hover:border-[var(--accent-border)] lg:flex"
            >
              <Dices className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>EXPLORAR</span>
            </button>

            <button
              type="button"
              onClick={() => setPresetModalOpen(true)}
              title="Presets e Sincronização QR Code"
              aria-label="Presets e Sincronização QR Code"
              className="font-mono-num hidden h-8 items-center gap-1.5 rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-1)] px-2.5 text-[10px] font-semibold tracking-wider text-[var(--ink-1)] uppercase transition hover:border-[var(--ink-2)] lg:flex"
            >
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
              <span>PRESETS</span>
            </button>

            <button
              type="button"
              onClick={resetAll}
              title="Limpar todos os ajustes"
              aria-label="Limpar todos os ajustes"
              className="hidden h-8 w-8 items-center justify-center rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-1)] text-[var(--ink-2)] transition hover:text-[var(--ink-1)] lg:flex"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            {/* Desktop UI Accent Swatch Selector */}
            <div
              role="group"
              aria-label="Cor de acento da interface"
              className="hidden h-8 items-center gap-1.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--surface-1)] px-2 xl:flex"
            >
              {UI_ACCENTS.map((a) => {
                const active = uiAccent === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setUiAccent(a.id)}
                    title={`Acento: ${a.label}`}
                    aria-label={`Acento de interface ${a.label}`}
                    aria-pressed={active}
                    className={`h-3.5 w-3.5 rounded-[1px] border transition ${
                      active ? 'scale-110 border-white' : 'border-black/60 opacity-65 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: a.hex }}
                  />
                );
              })}
            </div>

            {/* Mobile Overflow Menu Button (keeps mobile header to 4 uncluttered controls!) */}
            <button
              type="button"
              aria-expanded={mobileMenuOpen}
              aria-label="Mais ferramentas do estúdio"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className={`flex h-9 w-9 items-center justify-center rounded-[2px] border transition lg:hidden ${
                mobileMenuOpen
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-strong)] bg-[var(--surface-1)] text-[var(--ink-1)]'
              }`}
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            {/* Primary Export CTA */}
            <button
              type="button"
              onClick={() => setExportModalOpen(true)}
              className="font-mono-num flex h-9 shrink-0 items-center gap-1 rounded-[2px] bg-[var(--accent)] px-3 text-[11px] font-bold tracking-wider text-[var(--accent-ink)] uppercase transition hover:brightness-110 lg:h-8"
            >
              <span className="sm:hidden">HD</span>
              <span className="hidden sm:inline">EXPORTAR HD</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Mobile Compact Hardware Utility Tray (drops down on demand, never blocks permanently) */}
        {mobileMenuOpen && (
          <div className="border-t border-[var(--border-strong)] bg-[var(--surface-1)] lg:hidden">
            <div className="grid grid-cols-5 divide-x divide-[var(--border-subtle)] border-b border-[var(--border-subtle)]">
              <button
                type="button"
                disabled={futureLen === 0}
                onClick={() => {
                  redo();
                  setMobileMenuOpen(false);
                }}
                className="font-mono-num flex h-12 flex-col items-center justify-center gap-1 text-[9px] font-semibold text-[var(--ink-1)] uppercase disabled:opacity-30"
              >
                <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>REFAZER</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handleCycleSample();
                  setMobileMenuOpen(false);
                }}
                className="font-mono-num flex h-12 flex-col items-center justify-center gap-1 text-[9px] font-semibold text-[var(--ink-1)] uppercase"
              >
                <Images className="h-3.5 w-3.5" aria-hidden="true" />
                <span>EXEMPLO</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  randomizeCreative();
                  setMobileMenuOpen(false);
                }}
                className="font-mono-num flex h-12 flex-col items-center justify-center gap-1 text-[9px] font-semibold text-[var(--accent)] uppercase"
              >
                <Dices className="h-3.5 w-3.5" aria-hidden="true" />
                <span>EXPLORAR</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPresetModalOpen(true);
                  setMobileMenuOpen(false);
                }}
                className="font-mono-num flex h-12 flex-col items-center justify-center gap-1 text-[9px] font-semibold text-[var(--ink-1)] uppercase"
              >
                <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                <span>PRESETS</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  resetAll();
                  setMobileMenuOpen(false);
                }}
                className="font-mono-num flex h-12 flex-col items-center justify-center gap-1 text-[9px] font-semibold text-[var(--danger-tone)] uppercase"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>LIMPAR</span>
              </button>
            </div>

            <div className="flex items-center justify-between px-3 py-2">
              <span className="font-mono-num text-[10px] tracking-wider text-[var(--ink-3)] uppercase">
                ACENTO UI
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {UI_ACCENTS.map((a) => {
                  const active = uiAccent === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setUiAccent(a.id)}
                      aria-label={`Acento ${a.label}`}
                      aria-pressed={active}
                      className={`flex h-9 items-center gap-1.5 rounded-[2px] border px-2 text-[10px] font-medium ${
                        active
                          ? 'border-[var(--ink-1)] bg-[var(--surface-2)] text-[var(--ink-1)]'
                          : 'border-[var(--border-subtle)] text-[var(--ink-3)]'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-[1px]"
                        style={{ backgroundColor: a.hex }}
                      />
                      <span>{a.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* ─── WORKSPACE: STAGE + DESKTOP DOCK/PANEL OR MOBILE GRID DECK (conditionally mounted!) ─── */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <CanvasViewport
            canvasRef={canvasRef}
            imageMeta={imageSource?.meta ?? null}
            isWorkerBusy={isWorkerBusy}
            histogram={histogram}
            supportsFloatFbo={supportsFloatFbo}
            onFileDrop={handleFileLoad}
          />
          {isDesktop ? (
            <EffectDock thumbnails={thumbnails} onToast={showToast} />
          ) : (
            <MobileGridDeck
              thumbnails={thumbnails}
              luts={luts}
              onImportLutFile={handleImportLut}
              onDeleteLut={handleDeleteLut}
              onToast={showToast}
            />
          )}
        </main>

        {isDesktop && (
          <ControlPanel
            luts={luts}
            onImportLutFile={handleImportLut}
            onDeleteLut={handleDeleteLut}
            onToast={showToast}
          />
        )}
      </div>

      <Suspense fallback={null}>
        {exportModalOpen && (
          <ExportModal imageSource={imageSource} luts={luts} onToast={showToast} />
        )}
        {presetModalOpen && <PresetModal onToast={showToast} />}
      </Suspense>

      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed top-14 left-1/2 z-50 -translate-x-1/2"
      >
        {toast && (
          <div className="font-mono-num max-w-[92vw] truncate rounded-[2px] border border-[var(--accent-border)] bg-[var(--surface-1)] px-3.5 py-1.5 text-[11px] font-medium text-[var(--ink-1)]">
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
export default App;
