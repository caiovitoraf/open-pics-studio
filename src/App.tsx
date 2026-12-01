import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AppErrorBoundary, readAndClearRecoveryRecipeToken } from './components/AppErrorBoundary';
import { CanvasViewport } from './components/CanvasViewport';
import { StudioEngineController } from './components/StudioEngineController';
import { EditorPanels, EditorTabBar } from './editor/EditorPanels';
import { AppMenu, ToastHost, TopBar } from './editor/TopBar';
import { FILM_STOCKS } from './effects/filmStocks';
import { BUILTIN_PRESETS } from './effects/presets';
import { EFFECTS } from './effects/registry';
import {
  disposeImageSource,
  loadImageFile,
  type LoadedImageSource,
} from './engine/ImageLoader';
import {
  beginStage,
  dismissInterruptedSession,
  getInterruptedSession,
  isIOSDevice,
  markStageDone,
} from './engine/iosDiagnostics';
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
  clearSessionImage,
  consumeReloadReason,
  flushSessionNow,
  loadSession,
  peekSessionMeta,
  saveSessionImageFile,
  startRecipeAutosave,
} from './store/sessionPersistence';
import { isUntouchedDemoRecipe, MAX_LAYERS, useEditorStore } from './store/useEditorStore';
import { toast, useToast } from './ui/toast';

const ExportModal = lazy(() => import('./components/ExportModal'));
const PresetModal = lazy(() => import('./components/PresetModal'));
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
    const queries = [
      window.matchMedia('(min-width: 1024px)'),
      window.matchMedia('(max-height: 520px) and (orientation: landscape)'),
    ];
    queries.forEach((q) => q.addEventListener('change', sync));
    window.addEventListener('resize', sync);
    return () => {
      queries.forEach((q) => q.removeEventListener('change', sync));
      window.removeEventListener('resize', sync);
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

  const editorTab = useEditorStore((s) => s.editorTab);
  const useSidebar = useSidebarLayout();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const captureApiRef = useRef<((cb: (dataUrl: string | null) => void) => void) | null>(null);
  const sampleRgbApiRef = useRef<((uvX: number, uvY: number) => [number, number, number] | null) | null>(null);
  const sampleLoadSeqRef = useRef(0);
  const thumbGenRef = useRef<ThumbnailGenerator | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lutInputRef = useRef<HTMLInputElement>(null);
  const currentImageRef = useRef<LoadedImageSource | null>(null);

  const [imageSource, setImageSource] = useState<LoadedImageSource | null>(null);
  const [isLoadingImage, setIsLoadingImage] = useState(false);
  const [interruptedBanner, setInterruptedBanner] = useState<{ stage?: string } | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);
  // Bumping this remounts the WebGL engine (fresh canvas + context) without touching the photo or edit.
  const [engineKey, setEngineKey] = useState(0);
  const handleRetryEngine = useCallback(() => {
    setEngineError(null);
    setEngineKey((k) => k + 1);
  }, []);
  const [thumbnails, setThumbnails] = useState<ThumbnailMap>({});
  const [luts, setLuts] = useState<StoredLutRecord[]>([]);
  const [isWorkerBusy, setIsWorkerBusy] = useState(false);
  const [histogram, setHistogram] = useState<HistogramData | null>(null);
  const [supportsFloatFbo, setSupportsFloatFbo] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [effectsCatalogOpen, setEffectsCatalogOpen] = useState(false);
  useEffect(() => {
    if (editorTab !== 'looks') {
      setCatalogOpen(false);
      setEffectsCatalogOpen(false);
    }
  }, [editorTab]);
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
    setInterruptedBanner(null);
    setThumbnails({});

    if (!thumbGenRef.current) {
      thumbGenRef.current = new ThumbnailGenerator();
    }
    const essentialIds = FILM_STOCKS.filter((s) => s.featured).map((s) => s.id);
    void thumbGenRef.current.generateEssentials(next.thumbBitmap, essentialIds, (partial) => {
      setThumbnails((curr) => ({ ...curr, ...partial }));
    });
    if (!isIOSDevice()) {
      const effectIds = EFFECTS.map((e) => e.id);
      window.setTimeout(() => {
        if (currentImageRef.current !== next || !thumbGenRef.current) return;
        void thumbGenRef.current.generateEffects(next.thumbBitmap, effectIds, (partial) => {
          setThumbnails((curr) => ({ ...curr, ...partial }));
        });
      }, 400);
    }
  }, []);

  // Lazily generate remaining catalog films when catalog opens.
  useEffect(() => {
    if (!imageSource || !catalogOpen || editorTab !== 'looks') return;
    if (!thumbGenRef.current) thumbGenRef.current = new ThumbnailGenerator();
    const allFilmIds = FILM_STOCKS.map((s) => s.id);
    void thumbGenRef.current.generateFilmList(imageSource.thumbBitmap, allFilmIds, (partial) => {
      setThumbnails((curr) => ({ ...curr, ...partial }));
    });
  }, [imageSource, catalogOpen, editorTab]);

  // Every look that is in a layer gets its thumbnail, even outside the essentials
  // (Explorar, a recipe or a restored session can use any film or effect).
  const layerLookKeys = useEditorStore((s) =>
    s.recipe.layers
      .map((l) =>
        l.kind === 'film' && l.film ? `film:${l.film.stock}` : l.kind === 'effect' && l.effectId ? `effect:${l.effectId}` : ''
      )
      .filter(Boolean)
      .join(',')
  );
  useEffect(() => {
    const src = currentImageRef.current;
    if (!src || !layerLookKeys) return;
    const missing = layerLookKeys.split(',').filter((k) => !thumbnails[k]);
    if (missing.length === 0) return;
    if (!thumbGenRef.current) thumbGenRef.current = new ThumbnailGenerator();
    const onPartial = (partial: ThumbnailMap) => setThumbnails((curr) => ({ ...curr, ...partial }));
    const films = missing.filter((k) => k.startsWith('film:')).map((k) => k.slice(5));
    const effects = missing.filter((k) => k.startsWith('effect:')).map((k) => k.slice(7));
    if (films.length) void thumbGenRef.current.generateFilmList(src.thumbBitmap, films, onPartial);
    if (effects.length) void thumbGenRef.current.generateEffects(src.thumbBitmap, effects, onPartial);
    // `thumbnails` is read, not watched: a new look in a layer is what triggers this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layerLookKeys, imageSource]);

  // Generate real LUT and recipe previews once a photo is loaded without blocking boot.
  const customPresets = useEditorStore((s) => s.customPresets);
  useEffect(() => {
    if (!imageSource) return;
    const gen = thumbGenRef.current;
    if (!gen) return;
    const t = window.setTimeout(() => {
      if (currentImageRef.current !== imageSource) return;
      const patch: ThumbnailMap = {};
      for (const lut of luts) {
        const key = `lut:${lut.id}`;
        if (!thumbnails[key]) {
          const url = gen.generateLutThumb(imageSource.thumbBitmap, lut);
          if (url) patch[key] = url;
        }
      }
      if (!isIOSDevice() || editorTab === 'looks') {
        const allPresets = [...BUILTIN_PRESETS, ...customPresets];
        for (const p of allPresets) {
          const key = `preset:${p.id}`;
          if (!thumbnails[key]) {
            const url = gen.generateRecipeThumb(imageSource.thumbBitmap, p.recipe, luts);
            if (url) patch[key] = url;
          }
        }
      }
      if (Object.keys(patch).length > 0) {
        setThumbnails((curr) => ({ ...curr, ...patch }));
      }
    }, 350);
    return () => window.clearTimeout(t);
  }, [imageSource, luts, customPresets, editorTab]);

  const handleRequestThumbScope = useCallback(
    (scope: 'effects' | 'all-films') => {
      const src = currentImageRef.current;
      if (!src) return;
      if (!thumbGenRef.current) thumbGenRef.current = new ThumbnailGenerator();
      if (scope === 'effects') {
        void thumbGenRef.current.generateEffects(
          src.thumbBitmap,
          EFFECTS.map((e) => e.id),
          (partial) => setThumbnails((curr) => ({ ...curr, ...partial }))
        );
      } else {
        void thumbGenRef.current.generateFilmList(
          src.thumbBitmap,
          FILM_STOCKS.map((s) => s.id),
          (partial) => setThumbnails((curr) => ({ ...curr, ...partial }))
        );
      }
    },
    []
  );

  // Startup: restore the previous photo + edit if there is one (unless previous session crashed during open/export).
  const [sessionReady, setSessionReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const recipeAtBoot = useEditorStore.getState().recipe;
    const seq = ++sampleLoadSeqRef.current;

    (async () => {
      const meta = await peekSessionMeta();
      if (cancelled) return;

      if (!meta?.hasImage) {
        markStageDone();
        setIsLoadingImage(false);
        setSessionReady(true);
        return;
      }

      const interrupted = getInterruptedSession();
      if (interrupted.interrupted) {
        setInterruptedBanner({ stage: interrupted.stage });
        setIsLoadingImage(false);
        setSessionReady(true);
        return;
      }

      setIsLoadingImage(true);
      beginStage('abrindo', 'restaurando');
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
            beginStage('editando');
            restoredImage = true;
          }
        }
      } catch {
        restoredImage = false;
      }
      if (cancelled) return;
      if (!restoredImage && seq === sampleLoadSeqRef.current) {
        markStageDone();
        setIsLoadingImage(false);
      }

      // Don't override a recipe that arrived explicitly (shared link, crash recovery) or edits already made.
      const untouched = useEditorStore.getState().recipe === recipeAtBoot;
      if (recipe && untouched && restoredImage) {
        useEditorStore.getState().hydrateRecipe(recipe);
        showToast(
          reloadReason === 'update' ? 'App atualizado. Sua edição foi restaurada.' : 'Edição anterior restaurada.'
        );
      }
      setSessionReady(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [installImageSource, showToast]);

  const handleRetrySavedSession = useCallback(async () => {
    dismissInterruptedSession();
    setInterruptedBanner(null);
    const seq = ++sampleLoadSeqRef.current;
    setIsLoadingImage(true);
    beginStage('abrindo', 'tentativa manual');
    try {
      const { image, recipe } = await loadSession();
      if (image?.kind === 'file') {
        const src = await loadImageFile(image.blob, image.name);
        if (seq !== sampleLoadSeqRef.current) {
          disposeImageSource(src);
          return;
        }
        installImageSource(src);
        beginStage('editando');
        if (recipe) useEditorStore.getState().hydrateRecipe(recipe);
      } else {
        markStageDone();
        setIsLoadingImage(false);
      }
    } catch {
      markStageDone();
      setIsLoadingImage(false);
      showToast('Não foi possível reabrir a foto salva.');
    }
  }, [installImageSource, showToast]);

  const handleDiscardSavedSession = useCallback(async () => {
    dismissInterruptedSession();
    markStageDone();
    setInterruptedBanner(null);
    await clearSessionImage();
    showToast('Sessão anterior limpa.');
  }, [showToast]);

  // First-run hint, once per device, after the first photo is open and no other message is showing.
  const hasImage = Boolean(imageSource);
  useEffect(() => {
    if (!sessionReady || !hasImage) return;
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
  }, [sessionReady, hasImage, showToast]);

  // Autosave only after the restore attempt, so the default recipe never overwrites the saved one.
  useEffect(() => {
    if (!sessionReady) return;
    void flushSessionNow();
    return startRecipeAutosave();
  }, [sessionReady]);

  const handleFileLoad = useCallback(
    async (file: File) => {
      const seq = ++sampleLoadSeqRef.current;
      dismissInterruptedSession();
      setInterruptedBanner(null);
      setIsLoadingImage(true);
      beginStage('abrindo');
      try {
        const src = await loadImageFile(file, file.name);
        if (seq !== sampleLoadSeqRef.current) {
          disposeImageSource(src);
          return;
        }
        installImageSource(src);
        beginStage('editando');
        void saveSessionImageFile(file, file.name);
        // B11: the demo look is not the user's work; a real edit is kept (with a way out).
        const st = useEditorStore.getState();
        if (isUntouchedDemoRecipe(st.recipe)) {
          st.startFresh();
        } else {
          showToast('Edição mantida na nova foto.', { label: 'Começar do zero', run: () => useEditorStore.getState().resetAll() });
        }
      } catch (err) {
        markStageDone();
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
    // Release thumbnail WebGL VRAM before full-res export (crucial on iOS).
    thumbGenRef.current?.releaseContext();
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
        useEditorStore.getState().setEditorTab(tabs[Number(e.key) - 1], true);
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
  const handleSampleWhiteBalance = useCallback(
    (uvX: number, uvY: number) => {
      const sampler = sampleRgbApiRef.current;
      if (!sampler) return;
      const rgb = sampler(uvX, 1 - uvY);
      if (!rgb) {
        showToast('Toque dentro da foto para amostrar.');
        return;
      }
      const [r, g, b] = rgb;
      const lum = r * 0.2126 + g * 0.7152 + b * 0.0722;
      if (lum < 0.02 || lum > 0.99) {
        showToast('Escolha um ponto neutro com mais detalhe.');
        return;
      }
      const temperature = Math.max(-100, Math.min(100, Math.round((b - r) * 200)));
      const tint = Math.max(-100, Math.min(100, Math.round(((g - (r + b) * 0.5) * 400) / 1.5)));
      const st = useEditorStore.getState();
      st.commitSnapshot();
      st.updatePre({ temperature, tint });
      st.setEyedropperActive(false);
      showToast('Balanço de branco ajustado.', {
        label: 'Desfazer',
        run: () => useEditorStore.getState().undo(),
      });
    },
    [showToast]
  );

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
      catalogOpen={catalogOpen}
      onCloseCatalog={() => setCatalogOpen(false)}
      effectsCatalogOpen={effectsCatalogOpen}
      onOpenEffectsCatalog={() => setEffectsCatalogOpen(true)}
      onCloseEffectsCatalog={() => setEffectsCatalogOpen(false)}
      onRequestThumbScope={handleRequestThumbScope}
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
        sampleRgbApiRef={sampleRgbApiRef}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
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
        hasImage={hasImage}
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
            onOpenPhoto={() => fileInputRef.current?.click()}
            onSampleWhiteBalance={handleSampleWhiteBalance}
          />
          {interruptedBanner && !hasImage && (
            <div
              role="status"
              className="absolute inset-x-3 top-3 z-30 mx-auto flex max-w-md flex-wrap items-center justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-2)] px-3.5 py-2.5 text-xs text-[var(--ink-1)] shadow-lg"
            >
              <span className="min-w-0 flex-1 text-[var(--ink-2)]">
                A última sessão fechou ao {interruptedBanner.stage === 'exportando' ? 'exportar' : 'abrir'} uma foto.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRetrySavedSession}
                  className="min-h-[36px] rounded-[var(--radius-control)] bg-[var(--accent)] px-3 font-medium text-[#111214]"
                >
                  Tentar reabrir
                </button>
                <button
                  type="button"
                  onClick={handleDiscardSavedSession}
                  className="min-h-[36px] rounded-[var(--radius-control)] bg-[var(--surface-3)] px-3 text-[var(--ink-1)]"
                >
                  Limpar
                </button>
              </div>
            </div>
          )}
          <ToastHost className="absolute inset-x-0 bottom-3 z-40" />
        </main>

        {useSidebar && hasImage && (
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

      {!useSidebar && hasImage && (
        <section aria-label="Ferramentas de edição" className="relative shrink-0 bg-[var(--surface-1)]">
          <div
            className={`overflow-hidden border-t border-[var(--border-subtle)] ${
              (catalogOpen || effectsCatalogOpen) && editorTab === 'looks'
                ? // Typing a search: the keyboard takes half the screen, so the results take most of the rest.
                  'h-[min(52dvh,440px)] has-[input[type=search]:focus]:h-[72dvh]'
                : 'h-[184px]'
            }`}
          >
            <AppErrorBoundary compact>{panels('mobile')}</AppErrorBoundary>
          </div>
          <EditorTabBar />
        </section>
      )}

      <AppMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onOpenRecipes={openRecipes}
        onShowShortcuts={() => setShortcutsOpen(true)}
        hasImage={hasImage}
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
          {shortcutsOpen && <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />}
        </Suspense>
      </AppErrorBoundary>
    </div>
  );
}

export default App;
