import {
  ArrowUpRight,
  Bookmark,
  Dices,
  HelpCircle,
  ImagePlus,
  Images,
  MoreHorizontal,
  Palette,
  Redo2,
  RotateCcw,
  Undo2,
  X,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AppErrorBoundary, readAndClearRecoveryRecipeToken } from './components/AppErrorBoundary';
import { CanvasViewport } from './components/CanvasViewport';
import { StudioEngineController } from './components/StudioEngineController';
import {
  consumeReloadReason,
  flushSessionNow,
  loadSession,
  saveSessionImageFile,
  saveSessionSample,
  startRecipeAutosave,
} from './store/sessionPersistence';
import { BrandMark } from './components/ui/BrandMark';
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
import { MAX_LAYERS, UI_ACCENTS, useEditorStore } from './store/useEditorStore';

const MobileGridDeck = lazy(() => import('./components/MobileGridDeck'));
const ControlPanel = lazy(() => import('./components/ControlPanel'));
const EffectDock = lazy(() => import('./components/EffectDock'));
const ExportModal = lazy(() => import('./components/ExportModal'));
const PresetModal = lazy(() => import('./components/PresetModal'));
const ShortcutsDialog = lazy(() =>
  import('./components/ui/ShortcutsDialog').then((m) => ({ default: m.ShortcutsDialog }))
);

interface ViewportLayout {
  isDesktop: boolean;
  isCompactLandscape: boolean;
}

function readViewportLayout(): ViewportLayout {
  if (typeof window === 'undefined') return { isDesktop: true, isCompactLandscape: false };
  const isDesktop = window.matchMedia('(min-width: 1024px)').matches;
  const isCompactLandscape =
    !isDesktop && window.matchMedia('(max-height: 520px) and (orientation: landscape)').matches;
  return { isDesktop, isCompactLandscape };
}

function useViewportLayout(): ViewportLayout {
  const [layout, setLayout] = useState<ViewportLayout>(readViewportLayout);
  useEffect(() => {
    const mqDesktop = window.matchMedia('(min-width: 1024px)');
    const mqLandscape = window.matchMedia('(max-height: 520px) and (orientation: landscape)');
    const sync = () => setLayout(readViewportLayout());
    sync();
    mqDesktop.addEventListener('change', sync);
    mqLandscape.addEventListener('change', sync);
    window.addEventListener('resize', sync);
    return () => {
      mqDesktop.removeEventListener('change', sync);
      mqLandscape.removeEventListener('change', sync);
      window.removeEventListener('resize', sync);
    };
  }, []);
  return layout;
}

export function App() {
  const pastLen = useEditorStore((s) => s.past.length);
  const futureLen = useEditorStore((s) => s.future.length);
  const uiAccent = useEditorStore((s) => s.uiAccent);
  const exportModalOpen = useEditorStore((s) => s.exportModalOpen);
  const presetModalOpen = useEditorStore((s) => s.presetModalOpen);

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

  const { isDesktop, isCompactLandscape } = useViewportLayout();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const captureApiRef = useRef<((cb: (dataUrl: string | null) => void) => void) | null>(null);
  const sampleLoadSeqRef = useRef(0);
  const thumbGenRef = useRef<ThumbnailGenerator | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const headerRef = useRef<HTMLElement>(null);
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
  const [toast, setToast] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accentMenuOpen, setAccentMenuOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [exportPreviewUrl, setExportPreviewUrl] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3400);
    return () => window.clearTimeout(t);
  }, [toast]);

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
        showToast('Receita carregada pelo link compartilhado.');
      } else {
        showToast('Link de receita inválido ou corrompido — mantida a receita atual.');
      }
    };

    const recoveryToken = readAndClearRecoveryRecipeToken();
    if (recoveryToken) {
      const recovered = decodeRecipeFromToken(recoveryToken);
      if (recovered) {
        applyRecipe(recovered);
        showToast('Receita anterior restaurada automaticamente.');
      }
    }

    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, [applyRecipe, showToast]);

  // Close mobile/accent popovers on Esc or outside click
  useEffect(() => {
    if (!mobileMenuOpen && !accentMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setAccentMenuOpen(false);
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
        setAccentMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [accentMenuOpen, mobileMenuOpen]);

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
          showToast('Não foi possível carregar a imagem de exemplo.');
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
      showToast(`Exemplo: ${SAMPLES[nextIdx].name}`);
    } catch {
      if (seq === sampleLoadSeqRef.current) {
        setIsLoadingImage(false);
        showToast('Erro ao carregar imagem de exemplo.');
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
        showToast(`Carregada: ${file.name} (${src.meta.width}×${src.meta.height}px)`);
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
        showToast('Arquivo .cube excede o limite de 24 MB.');
        return;
      }
      try {
        const text = await file.text();
        const parsed = parseCubeLut(text, file.name);
        const record = await saveLutRecord(parsed);
        setLuts((prev) => [record, ...prev]);
        const added = addLutLayer(record.id, record.name);
        if (!added) {
          showToast(
            `LUT "${record.name}" salva na biblioteca, mas a pilha atingiu o limite de ${MAX_LAYERS} camadas.`
          );
        } else if (record.persisted === false) {
          showToast(
            `LUT "${record.name}" (${record.size}³) aplicada apenas nesta sessão (armazenamento cheio).`
          );
        } else {
          showToast(`LUT "${record.name}" (${record.size}³) salva e aplicada.`);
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
      showToast('LUT removida da biblioteca local.');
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

  const activeAccentMeta = UI_ACCENTS.find((a) => a.id === uiAccent) ?? UI_ACCENTS[0];

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[var(--surface-0)] text-[var(--ink-1)]">
      {/* Headless 60fps WebGL2 + Worker + Chameleon Atmosphere Controller */}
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

      {/* ─── SINGLE CLEAN KINO FLUX HEADER (Overlay Popover — Never Pushes Canvas!) ─── */}
      <header
        ref={headerRef}
        className="pt-safe px-safe relative z-30 shrink-0 border-b border-[var(--border-subtle)] bg-[var(--surface-0)]/88 backdrop-blur-md"
      >
        <div className="flex h-12 items-center justify-between gap-2 px-1 sm:px-3">
          {/* Left: Brand (01 · Flux Iris) + Open Photo */}
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex shrink-0 items-center gap-2 pr-1">
              <BrandMark size={24} />
              <span className="text-sm font-semibold tracking-[0.12em] text-[var(--ink-1)] lowercase">
                openpics
              </span>
            </div>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="kino-pill flex h-11 items-center gap-1.5 px-3.5 text-xs font-semibold text-[var(--ink-1)] lg:h-9"
            >
              <ImagePlus className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.5} aria-hidden="true" />
              <span>Foto</span>
            </button>

            <button
              type="button"
              onClick={handleCycleSample}
              title="Alternar foto de exemplo"
              className="kino-pill hidden h-9 items-center gap-1.5 px-3 text-xs font-medium text-[var(--ink-2)] hover:text-[var(--ink-1)] lg:flex"
            >
              <Images className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>Exemplo</span>
            </button>

            <button
              type="button"
              onClick={() => setPresetModalOpen(true)}
              title="Presets & sincronização PC ↔ Celular"
              className="kino-pill hidden h-9 items-center gap-1.5 px-3 text-xs font-medium text-[var(--ink-2)] hover:text-[var(--ink-1)] lg:flex"
            >
              <Bookmark className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>Receitas</span>
            </button>
          </div>

          {/* Right: Actions + Atmosphere Selector (ALL Breakpoints!) + Export HD */}
          <div className="flex shrink-0 items-center gap-1.5">
            {/* Desktop Undo / Redo / Random / Reset */}
            <div className="hidden items-center gap-1 lg:flex">
              <button
                type="button"
                disabled={pastLen === 0}
                onClick={undo}
                title="Desfazer (Ctrl+Z)"
                aria-label="Desfazer"
                className="kino-pill flex h-9 w-9 items-center justify-center text-[var(--ink-2)] hover:text-[var(--ink-1)] disabled:opacity-30"
              >
                <Undo2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={futureLen === 0}
                onClick={redo}
                title="Refazer (Ctrl+Shift+Z)"
                aria-label="Refazer"
                className="kino-pill flex h-9 w-9 items-center justify-center text-[var(--ink-2)] hover:text-[var(--ink-1)] disabled:opacity-30"
              >
                <Redo2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  randomizeCreative();
                  showToast('Combinação experimental gerada.');
                }}
                title="Explorar combinação criativa"
                className="kino-pill flex h-9 items-center gap-1.5 px-3 text-xs font-semibold text-[var(--ink-1)]"
              >
                <Dices className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.5} aria-hidden="true" />
                <span>Explorar</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  resetAll();
                  showToast('Foto restaurada ao original. (Desfazer restaura)');
                }}
                title="Limpar todas as edições"
                aria-label="Resetar todas as edições"
                className="kino-pill flex h-9 w-9 items-center justify-center text-[var(--ink-2)] hover:border-[var(--danger-tone)] hover:text-[var(--danger-tone)]"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              </button>

              {/* Desktop Atmosphere/Accent Picker — Visible at ALL >= 1024px (fixes 1024–1279px gap!) */}
              <div className="relative">
                <button
                  type="button"
                  aria-expanded={accentMenuOpen}
                  aria-label={`Tema de cor: ${activeAccentMeta.label}`}
                  onClick={() => setAccentMenuOpen((v) => !v)}
                  className="kino-pill flex h-9 items-center gap-1.5 px-3 text-xs font-medium text-[var(--ink-2)] hover:text-[var(--ink-1)]"
                >
                  <Palette className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.5} aria-hidden="true" />
                  <span className="hidden xl:inline">{activeAccentMeta.label}</span>
                </button>
                {accentMenuOpen && (
                  <div className="absolute top-11 right-0 z-50 w-56 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-1)] p-2.5 shadow-2xl">
                    <div className="px-2 pb-2 text-[11px] font-bold tracking-wider text-[var(--ink-3)] uppercase">
                      Atmosfera Kino Flux
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {UI_ACCENTS.map((acc) => {
                        const sel = uiAccent === acc.id;
                        return (
                          <button
                            key={acc.id}
                            type="button"
                            aria-pressed={sel}
                            onClick={() => {
                              setUiAccent(acc.id);
                              setAccentMenuOpen(false);
                              showToast(
                                acc.id === 'auto'
                                  ? 'Atmosfera Camaleão ativa (segue o filme).'
                                  : `Acento fixado em ${acc.label}.`
                              );
                            }}
                            className={`flex h-9 items-center gap-2 rounded-full border px-2.5 text-xs font-semibold transition ${
                              sel
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                : 'border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--ink-2)] hover:text-[var(--ink-1)]'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className="h-3 w-3 shrink-0 rounded-full"
                              style={{
                                background:
                                  acc.id === 'auto'
                                    ? 'conic-gradient(#ff5a47, #f5c438, #38bdf8, #ff4f9a, #ff5a47)'
                                    : acc.hex,
                              }}
                            />
                            <span className="truncate">{acc.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShortcutsOpen(true)}
                title="Gestos e atalhos (?)"
                aria-label="Gestos e atalhos"
                className="kino-pill flex h-9 w-9 items-center justify-center text-[var(--ink-2)] hover:text-[var(--ink-1)]"
              >
                <HelpCircle className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>

            {/* Mobile Overflow Popover Toggle (>= 44x44px!) */}
            <button
              type="button"
              aria-expanded={mobileMenuOpen}
              aria-label="Mais ferramentas do estúdio"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className={`kino-pill flex h-11 w-11 items-center justify-center lg:hidden ${
                mobileMenuOpen
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--ink-1)]'
              }`}
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <MoreHorizontal className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              )}
            </button>

            {/* Primary Export CTA (>= 44px mobile!) */}
            <button
              type="button"
              onClick={handleOpenExport}
              className="flex h-11 items-center gap-1 rounded-full bg-[var(--accent)] px-4 text-xs font-bold text-[var(--accent-ink)] transition hover:brightness-110 active:scale-95 lg:h-9"
            >
              <span>HD</span>
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* ─── MOBILE OVERLAY POPOVER MENU (ABSOLUTE — NEVER PUSHES OR SHRINKS CANVAS!) ─── */}
        {mobileMenuOpen && (
          <div className="absolute inset-x-3 top-full z-50 mt-2 space-y-3 rounded-3xl border border-[var(--border-strong)] bg-[var(--surface-1)]/96 p-3.5 shadow-2xl backdrop-blur-xl lg:hidden">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setPresetModalOpen(true);
                }}
                className="kino-pill flex min-h-[44px] items-center justify-center gap-2 px-3 text-xs font-semibold text-[var(--ink-1)]"
              >
                <Bookmark className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.5} aria-hidden="true" />
                <span>Receitas &amp; QR</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  randomizeCreative();
                  showToast('Combinação experimental gerada.');
                }}
                className="kino-pill flex min-h-[44px] items-center justify-center gap-2 px-3 text-xs font-semibold text-[var(--ink-1)]"
              >
                <Dices className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.5} aria-hidden="true" />
                <span>Explorar</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleCycleSample();
                }}
                className="kino-pill flex min-h-[44px] items-center justify-center gap-2 px-3 text-xs font-semibold text-[var(--ink-1)]"
              >
                <Images className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                <span>Trocar Exemplo</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShortcutsOpen(true);
                }}
                className="kino-pill flex min-h-[44px] items-center justify-center gap-2 px-3 text-xs font-semibold text-[var(--ink-1)]"
              >
                <HelpCircle className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                <span>Gestos &amp; Ajuda</span>
              </button>
            </div>

            {/* Atmosphere / Accent Swatches (stay open while testing!) */}
            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
              <div className="text-[11px] font-bold tracking-wider text-[var(--ink-3)] uppercase">
                Atmosfera &amp; Acento UI
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {UI_ACCENTS.map((acc) => {
                  const sel = uiAccent === acc.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      aria-pressed={sel}
                      onClick={() => setUiAccent(acc.id)}
                      className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border px-2 text-xs font-semibold transition ${
                        sel
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--ink-2)]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-3 w-3 shrink-0 rounded-full"
                        style={{
                          background:
                            acc.id === 'auto'
                              ? 'conic-gradient(#ff5a47, #f5c438, #38bdf8, #ff4f9a, #ff5a47)'
                              : acc.hex,
                        }}
                      />
                      <span className="truncate">{acc.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-2.5">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  resetAll();
                  showToast('Foto restaurada ao original. (Desfazer restaura)');
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[var(--danger-tone)]/40 bg-[var(--danger-soft)] text-xs font-bold text-[var(--danger-tone)]"
              >
                <RotateCcw className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                <span>Limpar todas as edições</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {/* ─── WORKSPACE: PORTRAIT, COMPACT LANDSCAPE, OR DESKTOP (CODE-SPLIT!) ─── */}
      <div
        className={`flex min-h-0 flex-1 overflow-hidden ${
          isCompactLandscape ? 'flex-row' : 'flex-row'
        }`}
      >
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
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
          <AppErrorBoundary compact>
            <Suspense fallback={null}>
              {isDesktop ? (
                <EffectDock thumbnails={thumbnails} onToast={showToast} />
              ) : !isCompactLandscape ? (
                <MobileGridDeck
                  thumbnails={thumbnails}
                  luts={luts}
                  imageMeta={imageSource?.meta ?? null}
                  isLandscape={false}
                  onImportLutFile={handleImportLut}
                  onDeleteLut={handleDeleteLut}
                  onToast={showToast}
                />
              ) : null}
            </Suspense>
          </AppErrorBoundary>
        </main>

        <AppErrorBoundary compact>
          <Suspense fallback={null}>
            {isDesktop ? (
              <ControlPanel
                luts={luts}
                thumbnails={thumbnails}
                onImportLutFile={handleImportLut}
                onDeleteLut={handleDeleteLut}
                onToast={showToast}
              />
            ) : isCompactLandscape ? (
              <MobileGridDeck
                thumbnails={thumbnails}
                luts={luts}
                imageMeta={imageSource?.meta ?? null}
                isLandscape
                onImportLutFile={handleImportLut}
                onDeleteLut={handleDeleteLut}
                onToast={showToast}
              />
            ) : null}
          </Suspense>
        </AppErrorBoundary>
      </div>

      <AppErrorBoundary compact onReset={() => { setExportModalOpen(false); setPresetModalOpen(false); }}>
        <Suspense fallback={null}>
          {exportModalOpen && (
            <ExportModal
              imageSource={imageSource}
              luts={luts}
              previewThumbUrl={exportPreviewUrl}
              onToast={showToast}
            />
          )}
          {presetModalOpen && <PresetModal onToast={showToast} />}
          {shortcutsOpen && (
            <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
          )}
        </Suspense>
      </AppErrorBoundary>

      {/* Safe-Area Aware Multi-line Kino Flux Toast */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed left-1/2 z-50 w-max max-w-[92vw] -translate-x-1/2"
        style={{ top: 'calc(env(safe-area-inset-top, 0px) + 3.5rem)' }}
      >
        {toast && (
          <div className="flex items-center gap-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-1)]/95 px-4 py-2 text-center text-xs font-medium text-[var(--ink-1)] shadow-2xl backdrop-blur-md">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]" aria-hidden="true" />
            <span className="line-clamp-2">{toast}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
