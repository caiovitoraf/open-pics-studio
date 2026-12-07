import { FILM_STOCKS, PICKABLE_FILMS } from '../effects/filmStocks';
import {
  createDefaultRecipe,
  createEffectLayer,
  createFilmLayer,
  createLutLayer,
  EFFECTS,
  PICKABLE_EFFECTS,
} from '../effects/registry';
import type { EditorRecipe, EffectId, FilmStockId } from '../types/editor';
import type { StoredLutRecord } from './lutStorage';
import { WebGLRenderer, type WorkerLayerOutput } from './WebGLRenderer';

export type ThumbnailMap = Record<string, string>;

export const THUMB_DISPLAY_SIZE = 168;

const VALID_FILM_IDS = new Set<string>(FILM_STOCKS.map((s) => s.id));
const VALID_EFFECT_IDS = new Set<string>(EFFECTS.map((e) => e.id));

let cachedThumbMime: 'image/webp' | 'image/jpeg' | null = null;
function getThumbMime(canvas: HTMLCanvasElement): 'image/webp' | 'image/jpeg' {
  if (cachedThumbMime) return cachedThumbMime;
  try {
    const probe = canvas.toDataURL('image/webp', 0.78);
    cachedThumbMime = probe.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
  } catch {
    cachedThumbMime = 'image/jpeg';
  }
  return cachedThumbMime;
}

/** Lightweight vertical column sort strictly for small pixel-sort preview thumbnails (keeps cpuEffects out of main bundle). */
function microPixelSortThumb(input: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(input);
  const col = new Int32Array(h);
  const lum = new Float32Array(h);
  const rBuf = new Uint8Array(h);
  const gBuf = new Uint8Array(h);
  const bBuf = new Uint8Array(h);

  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      const off = (y * w + x) * 4;
      lum[y] = (0.2126 * out[off] + 0.7152 * out[off + 1] + 0.0722 * out[off + 2]) / 255;
      rBuf[y] = out[off];
      gBuf[y] = out[off + 1];
      bBuf[y] = out[off + 2];
    }
    let y = 0;
    while (y < h) {
      if (lum[y] < 0.28 || lum[y] > 0.88) {
        y++;
        continue;
      }
      const start = y;
      const limit = Math.min(h, start + 34);
      while (y < limit && lum[y] >= 0.28 && lum[y] <= 0.88) y++;
      const span = y - start;
      if (span > 1) {
        const sub = col.subarray(0, span);
        for (let k = 0; k < span; k++) sub[k] = start + k;
        sub.sort((a, b) => lum[a] - lum[b]);
        for (let k = 0; k < span; k++) {
          const srcY = sub[k];
          const off = ((start + k) * w + x) * 4;
          out[off] = rBuf[srcY];
          out[off + 1] = gBuf[srcY];
          out[off + 2] = bBuf[srcY];
        }
      }
    }
  }
  return out;
}

interface ThumbTask {
  key: string;
  render: (renderer: WebGLRenderer, tw: number, th: number) => void;
}

/**
 * Reuses a single offscreen WebGL2 renderer across photo loads so GLSL shaders
 * are compiled once per session, with incremental/on-demand batches and explicit
 * VRAM release (`releaseContext`) before heavy full-resolution export on iOS.
 */
export class ThumbnailGenerator {
  private abortController: AbortController | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private renderer: WebGLRenderer | null = null;
  private sessionBitmap: ImageBitmap | null = null;
  private uploadedBitmap: ImageBitmap | null = null;
  private generatedKeys = new Set<string>();
  private sessionGen = 0;
  private queue: Promise<void> = Promise.resolve();

  cancel(): void {
    this.sessionGen++;
    this.abortController?.abort();
    this.abortController = null;
  }

  /**
   * Releases the WebGL2 context and offscreen canvas to return GPU memory to iOS
   * before heavy export. Keeps `generatedKeys` for the current image; the next
   * generation call seamlessly recreates the WebGL2 context if needed.
   */
  releaseContext(): void {
    this.cancel();
    if (this.renderer) {
      try {
        this.renderer.gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {
        // ignore
      }
      this.renderer.dispose(false);
      this.renderer = null;
    }
    if (this.canvas) {
      this.canvas.width = 0;
      this.canvas.height = 0;
      this.canvas = null;
    }
    this.uploadedBitmap = null;
  }

  dispose(): void {
    this.releaseContext();
    this.generatedKeys.clear();
    this.sessionBitmap = null;
  }

  private computeThumbSize(thumbBitmap: ImageBitmap): { tw: number; th: number } {
    const size = THUMB_DISPLAY_SIZE;
    const aspect = thumbBitmap.width / Math.max(1, thumbBitmap.height);
    const tw = aspect >= 1 ? size : Math.max(48, Math.round(size * aspect));
    const th = aspect >= 1 ? Math.max(48, Math.round(size / aspect)) : size;
    return { tw, th };
  }

  private ensureRenderer(
    thumbBitmap: ImageBitmap,
    tw: number,
    th: number
  ): { renderer: WebGLRenderer; canvas: HTMLCanvasElement } | null {
    if (this.renderer && this.renderer.isContextLost()) {
      this.renderer.dispose(false);
      this.renderer = null;
      this.uploadedBitmap = null;
      if (this.canvas) {
        this.canvas.width = 0;
        this.canvas.height = 0;
        this.canvas = null;
      }
    }
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
    }
    this.canvas.width = tw;
    this.canvas.height = th;
    if (!this.renderer) {
      try {
        this.renderer = new WebGLRenderer(this.canvas, true);
        this.uploadedBitmap = null;
      } catch {
        return null;
      }
    }
    if (this.uploadedBitmap !== thumbBitmap) {
      this.renderer.uploadSourceImage(thumbBitmap);
      this.uploadedBitmap = thumbBitmap;
    }
    return { renderer: this.renderer, canvas: this.canvas };
  }

  private syncSession(thumbBitmap: ImageBitmap): number {
    if (this.sessionBitmap !== thumbBitmap) {
      this.cancel();
      this.sessionBitmap = thumbBitmap;
      this.generatedKeys.clear();
    }
    if (!this.abortController || this.abortController.signal.aborted) {
      this.abortController = new AbortController();
    }
    return this.sessionGen;
  }

  private buildFilmTask(stockId: FilmStockId): ThumbTask {
    return {
      key: `film:${stockId}`,
      render: (renderer, tw, th) => {
        const r = createDefaultRecipe();
        if (stockId !== 'none') {
          r.layers = [createFilmLayer(stockId, {}, { id: `thumb-f-${stockId}` })];
        }
        renderer.render(r, {
          targetWidth: tw,
          targetHeight: th,
          fullWidth: tw,
          fullHeight: th,
        });
      },
    };
  }

  private buildEffectTask(effectId: EffectId): ThumbTask {
    return {
      key: `effect:${effectId}`,
      render: (renderer, tw, th) => {
        const r = createDefaultRecipe();
        const layer = createEffectLayer(effectId, {}, { id: `thumb-${effectId}` });
        r.layers = [layer];
        if (effectId === 'pixel-sort') {
          const upstream = renderer.readUpstreamPixelsForLayer(r, layer.id, tw, th);
          if (upstream) {
            const sorted = microPixelSortThumb(upstream.data, tw, th);
            const outputs = new Map<string, WorkerLayerOutput>([
              [layer.id, { data: sorted, width: tw, height: th }],
            ]);
            renderer.render(r, {
              targetWidth: tw,
              targetHeight: th,
              fullWidth: tw,
              fullHeight: th,
              workerOutputs: outputs,
            });
            return;
          }
        }
        renderer.render(r, {
          targetWidth: tw,
          targetHeight: th,
          fullWidth: tw,
          fullHeight: th,
        });
      },
    };
  }

  private enqueueTasks(
    thumbBitmap: ImageBitmap,
    tasks: ThumbTask[],
    onBatch: (partial: ThumbnailMap) => void
  ): Promise<void> {
    const gen = this.syncSession(thumbBitmap);
    const ac = this.abortController!;

    const run = async () => {
      if (gen !== this.sessionGen || ac.signal.aborted) return;

      const pending = tasks.filter((t) => !this.generatedKeys.has(t.key));
      if (pending.length === 0) return;

      const { tw, th } = this.computeThumbSize(thumbBitmap);
      const ctx = this.ensureRenderer(thumbBitmap, tw, th);
      if (!ctx) return;

      const { renderer, canvas } = ctx;
      const mime = getThumbMime(canvas);
      const batchSize = 12;

      for (let i = 0; i < pending.length; i += batchSize) {
        if (gen !== this.sessionGen || ac.signal.aborted || renderer.isContextLost()) break;
        const partial: ThumbnailMap = {};
        let count = 0;

        for (let j = i; j < Math.min(pending.length, i + batchSize); j++) {
          if (gen !== this.sessionGen || ac.signal.aborted) break;
          const t = pending[j];
          if (this.generatedKeys.has(t.key)) continue;
          try {
            t.render(renderer, tw, th);
            partial[t.key] = canvas.toDataURL(mime, 0.78);
            this.generatedKeys.add(t.key);
            count++;
          } catch {
            // Skip single thumbnail failure gracefully
          }
        }

        if (count > 0 && gen === this.sessionGen && !ac.signal.aborted) {
          onBatch(partial);
          await new Promise((r) => setTimeout(r, 8));
        }
      }
    };

    const next = this.queue.then(run, run);
    this.queue = next.catch(() => {});
    return next;
  }

  /**
   * Generates the original ('effect:none') thumbnail plus only the requested essential film IDs
   * (e.g. featured 12 stocks) so initial editor boot stays lightweight on iOS.
   */
  generateEssentials(
    thumbBitmap: ImageBitmap,
    filmIds: string[],
    onBatch: (partial: ThumbnailMap) => void
  ): Promise<void> {
    const tasks: ThumbTask[] = [
      {
        key: 'effect:none',
        render: (renderer, tw, th) => {
          renderer.render(createDefaultRecipe(), {
            targetWidth: tw,
            targetHeight: th,
            fullWidth: tw,
            fullHeight: th,
          });
        },
      },
    ];
    for (const id of filmIds) {
      if (VALID_FILM_IDS.has(id)) {
        tasks.push(this.buildFilmTask(id as FilmStockId));
      }
    }
    return this.enqueueTasks(thumbBitmap, tasks, onBatch);
  }

  /**
   * Lazily generates thumbnails for the given film stock IDs, skipping any already
   * generated for the current `thumbBitmap`.
   */
  generateFilmList(
    thumbBitmap: ImageBitmap,
    filmIds: string[],
    onBatch: (partial: ThumbnailMap) => void
  ): Promise<void> {
    const tasks: ThumbTask[] = [];
    for (const id of filmIds) {
      if (VALID_FILM_IDS.has(id)) {
        tasks.push(this.buildFilmTask(id as FilmStockId));
      }
    }
    return this.enqueueTasks(thumbBitmap, tasks, onBatch);
  }

  /**
   * Lazily generates thumbnails for the requested effect IDs, skipping any already
   * generated for the current `thumbBitmap`.
   */
  generateEffects(
    thumbBitmap: ImageBitmap,
    effectIds: string[],
    onBatch: (partial: ThumbnailMap) => void
  ): Promise<void> {
    const tasks: ThumbTask[] = [];
    for (const id of effectIds) {
      if (VALID_EFFECT_IDS.has(id)) {
        tasks.push(this.buildEffectTask(id as EffectId));
      }
    }
    return this.enqueueTasks(thumbBitmap, tasks, onBatch);
  }

  /**
   * Renders a real WebGL2 preview thumbnail data URL for a custom .cube LUT.
   */
  generateLutThumb(thumbBitmap: ImageBitmap, lut: StoredLutRecord): string | null {
    try {
      const { tw, th } = this.computeThumbSize(thumbBitmap);
      const ctx = this.ensureRenderer(thumbBitmap, tw, th);
      if (!ctx) return null;
      const { renderer, canvas } = ctx;
      renderer.syncLuts([lut]);
      const r = createDefaultRecipe();
      r.layers = [createLutLayer(lut.id, lut.name, { id: `thumb-lut-${lut.id}` })];
      renderer.render(r, {
        targetWidth: tw,
        targetHeight: th,
        fullWidth: tw,
        fullHeight: th,
      });
      return canvas.toDataURL(getThumbMime(canvas), 0.78);
    } catch {
      return null;
    }
  }

  /**
   * Renders a real WebGL2 preview thumbnail data URL for a saved/built-in recipe.
   */
  generateRecipeThumb(
    thumbBitmap: ImageBitmap,
    recipe: EditorRecipe,
    luts?: StoredLutRecord[]
  ): string | null {
    try {
      const { tw, th } = this.computeThumbSize(thumbBitmap);
      const ctx = this.ensureRenderer(thumbBitmap, tw, th);
      if (!ctx) return null;
      const { renderer, canvas } = ctx;
      if (luts && luts.length > 0) {
        renderer.syncLuts(luts);
      }
      const workerOutputs = new Map<string, WorkerLayerOutput>();
      for (const layer of recipe.layers) {
        if (layer.enabled && layer.kind === 'effect' && layer.effectId === 'pixel-sort') {
          const upstream = renderer.readUpstreamPixelsForLayer(recipe, layer.id, tw, th);
          if (upstream) {
            workerOutputs.set(layer.id, {
              data: microPixelSortThumb(upstream.data, tw, th),
              width: tw,
              height: th,
            });
          }
        }
      }
      renderer.render(recipe, {
        targetWidth: tw,
        targetHeight: th,
        fullWidth: tw,
        fullHeight: th,
        ...(workerOutputs.size > 0 ? { workerOutputs } : {}),
      });
      return canvas.toDataURL(getThumbMime(canvas), 0.78);
    } catch {
      return null;
    }
  }

  /**
   * Generates all standard thumbnails (original, every pickable film prioritized by featured, and all effects).
   */
  async generateAll(
    thumbBitmap: ImageBitmap,
    onBatch: (partial: ThumbnailMap) => void
  ): Promise<void> {
    this.cancel();
    this.sessionBitmap = thumbBitmap;
    this.generatedKeys.clear();

    const prioritizedFilmIds = [
      'none',
      ...PICKABLE_FILMS.filter((s) => s.featured).map((s) => s.id),
      ...PICKABLE_FILMS.filter((s) => !s.featured).map((s) => s.id),
    ];
    const allEffectIds = PICKABLE_EFFECTS.map((e) => e.id);

    await this.generateEssentials(thumbBitmap, prioritizedFilmIds, onBatch);
    await this.generateEffects(thumbBitmap, allEffectIds, onBatch);
  }
}
