import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AppErrorBoundary, readAndClearRecoveryRecipeToken } from './components/AppErrorBoundary';
import { CanvasViewport } from './components/CanvasViewport';
import { StudioEngineController } from './components/StudioEngineController';
import { EditorPanels, EditorTabBar } from './editor/EditorPanels';
import { AppMenu, ToastHost, TopBar } from './editor/TopBar';
import {
  disposeImageSource,
  loadImageFile,
  loadSampleImage,
  SAMPLES,
  type LoadedImageSource,
} from './engine/ImageLoader';
import { MAX_CUBE_TEXT_BYTES, parseCubeLut } from './engine/LutLoader';
import {
  deleteLutRecord,
  listStoredLuts,
  saveLutRecord,
  type StoredLutRecord,
} from './engine/lutStorage';
import { ThumbnailGenerator, type ThumbnailMap } from './engine/ThumbnailGenerator';
import type { HistogramData } from './engine/WebGLRenderer';
import { decodeRecipeFromToken, readRecipeFromCurrentUrl } from './store/recipeCodec';
import {
  consumeReloadReason,
  flushSessionNow,
  loadSession,
  saveSessionImageFile,
  saveSessionSample,
  startRecipeAutosave,
} from './store/sessionPersistence';
import { getSelectedLayer, isUntouchedDemoRecipe, MAX_LAYERS, useEditorStore } from './store/useEditorStore';
import { toast, useToast } from './ui/toast';

const ExportModal = lazy(() => import('./components/ExportModal'));
const PresetModal = lazy(() => import('./components/PresetModal'));
const FilmCatalogModal = lazy(() =>
  import('./components/ui/FilmCatalogModal').then((m) => ({ default: m.FilmCatalogModal }))
);
const ShortcutsDialog = lazy(() =>
  import('./components/ui/ShortcutsDialog').then((m) => ({ default: m.ShortcutsDialog }))
);

/** Sidebar layout on wide screens and on phones held sideways (short landscape). */
function readUseSidebar(): boolean {
  if (typeof window === 'undefined') return true;
  return (
    window.matchMedia('(min-width: 1024px)').matches ||
    window.matchMedia('(max-height: 520px) and (orientation: landscape)').matches
  );
}

function useSidebarLayout(): boolean {
  const [sidebar, setSidebar] = useState(readUseSidebar);
  useEffect(() => {
    const sync = () => setSidebar(readUseSidebar());
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
    };
  }, []);
  return sidebar;
}

export function App() {
  const exportModalOpen = useEditorStore((s) => s.exportModalOpen);
  const presetModalOpen = useEditorStore((s) => s.presetModalOpen);

  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);
  const setPresetModalOpen = useEditorStore((s) => s.setPresetModalOpen);
  const addLutLayer = useEditorStore((s) => s.addLutLayer);
  const removeLayersByLutId = useEditorStore((s) => s.removeLayersByLutId);
  const applyRecipe = useEditorStore((s) => s.applyRecipe);
  const applyFilmLook = useEditorStore((s) => s.applyFilmLook);
  const activeStockId = useEditorStore((s) => {
    const l = getSelectedLayer(s.recipe.layers, s.selectedLayerId);
    return l?.kind === 'film' && l.film ? l.film.stock : null;
  });

  const useSidebar = useSidebarLayout();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const captureApiRef = useRef<((cb: (dataUrl: string | null) => void) => void) | null>(null);
  const sampleLoadSeqRef = useRef(0);
  const thumbGenRef = useRef<ThumbnailGenerator | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lutInputRef = useRef<HTMLInputElement>(null);
  const currentImageRef = useRef<LoadedImageSource | null>(null);

  const [imageSource, setImageSource] = useState<LoadedImageSource | null>(null);
  const [isLoadingImage, setIsLoadingImage] = useState(true);
  const [engineError, setEngineError] = useState<string | null>(null);
  // Bumping this remounts the WebGL engine (fresh canvas + context) without touching the photo or edit.
  const [engineKey, setEngineKey] = useState(0);
  const handleRetryEngine = useCallback(() => {
    setEngineError(null);
    setEngineKey((k) => k + 1);
  }, []);
  const [sampleIndex, setSampleIndex] = useState(0);
  const [thumbnails, setThumbnails] = useState<ThumbnailMap>({});
  const [luts, setLuts] = useState<StoredLutRecord[]>([]);
  const [isWorkerBusy, setIsWorkerBusy] = useState(false);
  const [histogram, setHistogram] = useState<HistogramData | null>(null);
  const [supportsFloatFbo, setSupportsFloatFbo] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [exportPreviewUrl, setExportPreviewUrl] = useState<string | null>(null);

  const showToast = toast;

  // Clean up ThumbnailGenerator & ImageSource on unmount
  useEffect(() => {
    return () => {
      thumbGenRef.current?.dispose();
      thumbGenRef.current = null;
      disposeImageSource(currentImageRef.current);
      currentImageRef.current = null;
    };
  }, []);

  // Hydrate persistent .cube LUT library from IndexedDB on startup
  useEffect(() => {
    let active = true;
    listStoredLuts().then((stored) => {
      if (active) setLuts(stored);
    });
    return () => {
      active = false;
    };
  }, []);

  // Hydrate recipe from URL hash (#recipe=...) or crash-recovery backup
  useEffect(() => {
    const syncFromHash = () => {
      const { found, recipe: fromUrl } = readRecipeFromCurrentUrl();
      if (!found) return;
      if (fromUrl) {
        applyRecipe(fromUrl);
        showToast('Receita do link aplicada.');
      } else {
        showToast('Esse link de receita não abriu. Sua edição continua igual.');
      }
    };

    const recoveryToken = readAndClearRecoveryRecipeToken();
    if (recoveryToken) {
      const recovered = decodeRecipeFromToken(recoveryToken);
      if (recovered) {
        applyRecipe(recovered);
        showToast('Edição anterior restaurada.');
      }
    }

    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, [applyRecipe, showToast]);

  const installImageSource = useCallback((next: LoadedImageSource) => {
    const prev = currentImageRef.current;
    currentImageRef.current = next;
    if (prev && prev !== next) {
      // Defer disposal slightly so in-flight uploads finish cleanly
      window.setTimeout(() => disposeImageSource(prev), 120);
    }
    setImageSource(next);
    setIsLoadingImage(false);
    setThumbnails({});

    if (!thumbGenRef.current) {
      thumbGenRef.current = new ThumbnailGenerator();
    }
    thumbGenRef.current.generateAll(next.thumbBitmap, (partial) => {
      setThumbnails((curr) => ({ ...curr, ...partial }));
    });
  }, []);

  // Load initial sample photo on startup
  const loadInitialSample = useCallback(() => {
    const seq = ++sampleLoadSeqRef.current;
    setIsLoadingImage(true);
    setEngineError(null);
    loadSampleImage(SAMPLES[0].id)
      .then((src) => {
        if (seq === sampleLoadSeqRef.current) {
          installImageSource(src);
          void saveSessionSample(SAMPLES[0].id);
        } else disposeImageSource(src);
      })
      .catch(() => {
        if (seq === sampleLoadSeqRef.current) {
          setIsLoadingImage(false);
          showToast('Não deu para abrir a foto de exemplo.');
        }
      });
  }, [installImageSource, showToast]);

  // Startup: restore the previous session (photo + edit) if there is one, else load the sample.
  const [sessionReady, setSessionReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const recipeAtBoot = useEditorStore.getState().recipe;
    const seq = ++sampleLoadSeqRef.current;
    setIsLoadingImage(true);

    (async () => {
      const { image, recipe } = await loadSession();
      if (cancelled) return;
      const reloadReason = consumeReloadReason();
      let restoredImage = false;
      try {
        if (image?.kind === 'file') {
          const src = await loadImageFile(image.blob, image.name);
          if (cancelled || seq !== sampleLoadSeqRef.current) {
            disposeImageSource(src);
          } else {
            installImageSource(src);
            restoredImage = true;
          }
        } else if (image?.kind === 'sample') {
          const idx = Math.max(0, SAMPLES.findIndex((s) => s.id === image.id));
          const src = await loadSampleImage(SAMPLES[idx].id);
          if (cancelled || seq !== sampleLoadSeqRef.current) {
            disposeImageSource(src);
          } else {
            installImageSource(src);
            setSampleIndex(idx);
            restoredImage = true;
          }
        }
      } catch {
        restoredImage = false;
      }
      if (cancelled) return;
      if (!restoredImage && seq === sampleLoadSeqRef.current) loadInitialSample();

      // Don't override a recipe that arrived explicitly (shared link, crash recovery) or edits already made.
      const untouched = useEditorStore.getState().recipe === recipeAtBoot;
      if (recipe && untouched) {
        useEditorStore.getState().hydrateRecipe(recipe);
        if (restoredImage) {
          showToast(
            reloadReason === 'update'
              ? 'App atualizado. Sua edição foi restaurada.'
              : 'Edição anterior restaurada.'
          );
        }
      }
      setSessionReady(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [installImageSource, loadInitialSample, showToast]);

  // First-run hint, once per device, and only if no other message is showing.
  useEffect(() => {
    if (!sessionReady) return;
    const KEY = 'openpics_hint_compare_v1';
    try {
      if (localStorage.getItem(KEY)) return;
    } catch {
      return;
    }
    const t = window.setTimeout(() => {
      if (useToast.getState().current) return;
      showToast('Dica: segure a foto para ver o original.');
      try {
        localStorage.setItem(KEY, '1');
      } catch {
        /* private mode: hint may repeat, harmless */
      }
    }, 2500);
    return () => window.clearTimeout(t);
  }, [sessionReady, showToast]);

  // Autosave only after the restore attempt, so the default recipe never overwrites the saved one.
  useEffect(() => {
    if (!sessionReady) return;
    void flushSessionNow();
    return startRecipeAutosave();
  }, [sessionReady]);

  const handleCycleSample = useCallback(async () => {
    const nextIdx = (sampleIndex + 1) % SAMPLES.length;
    setSampleIndex(nextIdx);
    const seq = ++sampleLoadSeqRef.current;
    setIsLoadingImage(true);
    try {
      const src = await loadSampleImage(SAMPLES[nextIdx].id);
      if (seq !== sampleLoadSeqRef.current) {
        disposeImageSource(src);
        return;
      }
      installImageSource(src);
      void saveSessionSample(SAMPLES[nextIdx].id);
      
    } catch {
      if (seq === sampleLoadSeqRef.current) {
        setIsLoadingImage(false);
        showToast('Não deu para abrir a foto de exemplo.');
      }
    }
  }, [installImageSource, sampleIndex, showToast]);

  const handleFileLoad = useCallback(
    async (file: File) => {
      const seq = ++sampleLoadSeqRef.current;
      setIsLoadingImage(true);
      try {
        const src = await loadImageFile(file, file.name);
        if (seq !== sampleLoadSeqRef.current) {
          disposeImageSource(src);
          return;
        }
        installImageSource(src);
        void saveSessionImageFile(file, file.name);
        // B11: the demo look is not the user's work; a real edit is kept (with a way out).
        const st = useEditorStore.getState();
        if (isUntouchedDemoRecipe(st.recipe)) {
          st.startFresh();
        } else {
          showToast('Edição mantida na nova foto.', { label: 'Começar do zero', run: () => useEditorStore.getState().resetAll() });
        }
      } catch (err) {
        if (seq === sampleLoadSeqRef.current) setIsLoadingImage(false);
        showToast(err instanceof Error ? err.message : 'Não foi possível abrir esta imagem.');
      }
    },
    [installImageSource, showToast]
  );

  const handleImportLut = useCallback(
    async (file: File) => {
      if (file.size > MAX_CUBE_TEXT_BYTES) {
        showToast('Esse arquivo .cube passa de 24 MB.');
        return;
      }
      try {
        const text = await file.text();
        const parsed = parseCubeLut(text, file.name);
        const record = await saveLutRecord(parsed);
        setLuts((prev) => [record, ...prev]);
        const added = addLutLayer(record.id, record.name);
        if (!added) {
          showToast(`LUT "${record.name}" salva. A foto já tem ${MAX_LAYERS} camadas, tire uma para aplicar.`);
        } else if (record.persisted === false) {
          showToast(`LUT "${record.name}" aplicada só nesta sessão: o armazenamento está cheio.`);
        } else {
          showToast(`LUT "${record.name}" aplicada.`);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Erro ao importar arquivo .cube.');
      }
    },
    [addLutLayer, showToast]
  );

  const handleDeleteLut = useCallback(
    async (id: string) => {
      await deleteLutRecord(id);
      setLuts((prev) => prev.filter((l) => l.id !== id));
      removeLayersByLutId(id);
      showToast('LUT apagada deste aparelho.');
    },
    [removeLayersByLutId, showToast]
  );

  const handleOpenExport = useCallback(() => {
    // Open first: this commits any staged preview layer, so the capture below and the export
    // both use exactly what is on screen. The frame preview is a capture of the EDITED render.
    setExportPreviewUrl(null);
    setExportModalOpen(true);
    const capture = captureApiRef.current;
    if (!capture || !currentImageRef.current) return;
    let settled = false;
    // '' = capture unavailable (the modal shows a note instead of a spinner)
    const fallback = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      setExportPreviewUrl('');
    }, 4000);
    capture((url) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(fallback);
      setExportPreviewUrl(url ?? '');
    });
  }, [setExportModalOpen]);

  // Global keyboard shortcuts (Ctrl/Cmd+Z, Shift+Z, Paste image)
  useEffect(() => {
    const isEditable = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      if (!el) return false;
      if (el.isContentEditable) return true;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    };
    const isModalOpen = () => Boolean(document.querySelector('dialog[open]'));

    const onKeyDown = (e: KeyboardEvent) => {
      if (isModalOpen() || isEditable(e.target)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (e.key === '?' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setShortcutsOpen(true);
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && /^[1-5]$/.test(e.key)) {
        const tabs = ['looks', 'adjust', 'texture', 'crop', 'layers'] as const;
        useEditorStore.getState().setEditorTab(tabs[Number(e.key) - 1]);
      }
    };
    const onPaste = (e: ClipboardEvent) => {
      if (isModalOpen() || isEditable(e.target)) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) handleFileLoad(f);
          break;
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

  const openLutPicker = useCallback(() => lutInputRef.current?.click(), []);
  const openRecipes = useCallback(() => setPresetModalOpen(true), [setPresetModalOpen]);

  const panels = (variant: 'mobile' | 'desktop') => (
    <EditorPanels
      variant={variant}
      thumbnails={thumbnails}
      luts={luts}
      imageMeta={imageSource?.meta ?? null}
      onOpenCatalog={() => setCatalogOpen(true)}
      onOpenRecipes={openRecipes}
      onImportLut={openLutPicker}
      onDeleteLut={handleDeleteLut}
    />
  );

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[var(--surface-0)] text-[var(--ink-1)]">
      <StudioEngineController
        key={engineKey}
        canvasRef={canvasRef}
        imageSource={imageSource}
        luts={luts}
        onSupportsFloatChange={setSupportsFloatFbo}
        onWorkerBusyChange={setIsWorkerBusy}
        onHistogramChange={setHistogram}
        onEngineError={setEngineError}
        captureApiRef={captureApiRef}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.heic,.heif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileLoad(f);
          e.target.value = '';
        }}
      />
      <input
        ref={lutInputRef}
        type="file"
        accept=".cube"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImportLut(f);
          e.target.value = '';
        }}
      />

      <TopBar
        onOpenPhoto={() => fileInputRef.current?.click()}
        onOpenMenu={() => setMenuOpen(true)}
        onExport={handleOpenExport}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <CanvasViewport
            canvasRef={canvasRef}
            imageMeta={imageSource?.meta ?? null}
            isWorkerBusy={isWorkerBusy}
            isLoadingImage={isLoadingImage}
            engineError={engineError}
            histogram={histogram}
            supportsFloatFbo={supportsFloatFbo}
            onFileDrop={handleFileLoad}
            onRetryEngine={handleRetryEngine}
          />
          {useSidebar && <ToastHost className="absolute inset-x-0 bottom-4 z-40" />}
        </main>

        {useSidebar && (
          <aside
            aria-label="Ferramentas de edição"
            className="pr-safe flex w-[340px] shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--surface-1)] lg:w-[360px]"
          >
            <EditorTabBar orientation="top" />
            <div className="studio-scroll min-h-0 flex-1 overflow-y-auto p-4">
              <AppErrorBoundary compact>{panels('desktop')}</AppErrorBoundary>
            </div>
            {imageSource && (
              <p className="truncate border-t border-[var(--border-subtle)] px-4 py-2 text-xs text-[var(--ink-3)]">
                {imageSource.meta.name} · {imageSource.meta.width} × {imageSource.meta.height} px
                {isWorkerBusy ? ' · processando…' : ''}
              </p>
            )}
          </aside>
        )}
      </div>

      {!useSidebar && (
        <section aria-label="Ferramentas de edição" className="relative shrink-0 bg-[var(--surface-1)]">
          <ToastHost className="absolute inset-x-0 bottom-full z-40 mb-3" />
          <div className="h-[184px] overflow-hidden border-t border-[var(--border-subtle)]">
            <AppErrorBoundary compact>{panels('mobile')}</AppErrorBoundary>
          </div>
          <EditorTabBar />
        </section>
      )}

      <AppMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onOpenRecipes={openRecipes}
        onImportLut={openLutPicker}
        onNextSample={handleCycleSample}
        onShowShortcuts={() => setShortcutsOpen(true)}
      />

      <AppErrorBoundary
        compact
        onReset={() => {
          setExportModalOpen(false);
          setPresetModalOpen(false);
        }}
      >
        <Suspense fallback={null}>
          {exportModalOpen && (
            <ExportModal imageSource={imageSource} luts={luts} previewThumbUrl={exportPreviewUrl} onToast={showToast} />
          )}
          {presetModalOpen && <PresetModal onToast={showToast} />}
          {catalogOpen && (
            <FilmCatalogModal
              open={catalogOpen}
              onClose={() => setCatalogOpen(false)}
              activeStockId={activeStockId}
              thumbnails={thumbnails}
              onSelectStock={(id) => {
                const r = applyFilmLook(id);
                if (r === 'limit') showToast(`A foto já tem ${MAX_LAYERS} camadas. Tire uma para empilhar outra.`);
              }}
            />
          )}
          {shortcutsOpen && <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />}
        </Suspense>
      </AppErrorBoundary>
    </div>
  );
}

export default App;
