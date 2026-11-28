import { FILM_STOCKS } from '../effects/filmStocks';
import {
  createDefaultRecipe,
  createEffectLayer,
  createFilmLayer,
  EFFECTS,
} from '../effects/registry';
import { runPixelSort, toPixelSortParams } from './cpuEffects';
import { computeResolutionScale } from './cropMath';
import { WebGLRenderer, type WorkerLayerOutput } from './WebGLRenderer';

export type ThumbnailMap = Record<string, string>;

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

/**
 * Reuses a single offscreen WebGL2 renderer across photo loads so ~32 GLSL shaders
 * are compiled once per session instead of every time a photo or sample changes.
 */
export class ThumbnailGenerator {
  private abortController: AbortController | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private renderer: WebGLRenderer | null = null;

  cancel(): void {
    this.abortController?.abort();
    this.abortController = null;
  }

  dispose(): void {
    this.cancel();
    if (this.renderer) {
      this.renderer.dispose(true);
      this.renderer = null;
    }
    this.canvas = null;
  }

  private ensureRenderer(tw: number, th: number): WebGLRenderer | null {
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
    }
    this.canvas.width = tw;
    this.canvas.height = th;
    if (!this.renderer) {
      try {
        this.renderer = new WebGLRenderer(this.canvas, true);
      } catch {
        return null;
      }
    }
    return this.renderer;
  }

  async generateAll(
    thumbBitmap: ImageBitmap,
    onBatch: (partial: ThumbnailMap) => void
  ): Promise<void> {
    this.cancel();
    const ac = new AbortController();
    this.abortController = ac;

    const size = 112;
    const aspect = thumbBitmap.width / Math.max(1, thumbBitmap.height);
    const tw = aspect >= 1 ? size : Math.max(48, Math.round(size * aspect));
    const th = aspect >= 1 ? Math.max(48, Math.round(size / aspect)) : size;

    const renderer = this.ensureRenderer(tw, th);
    if (!renderer || !this.canvas) return;
    const canvas = this.canvas;
    renderer.uploadSourceImage(thumbBitmap);

    const mime = getThumbMime(canvas);
    const tasks: Array<{ key: string; render: () => void }> = [];

    tasks.push({
      key: 'effect:none',
      render: () => {
        renderer.render(createDefaultRecipe(), {
          targetWidth: tw,
          targetHeight: th,
          fullWidth: tw,
          fullHeight: th,
        });
      },
    });

    // Prioritize featured films first so initial "TODOS" and "FILME 35MM" view fills instantly
    const prioritizedStocks = [
      ...FILM_STOCKS.filter((s) => s.id === 'none' || s.featured),
      ...FILM_STOCKS.filter((s) => s.id !== 'none' && !s.featured),
    ];

    for (const stock of prioritizedStocks) {
      tasks.push({
        key: `film:${stock.id}`,
        render: () => {
          const r = createDefaultRecipe();
          if (stock.id !== 'none') {
            r.layers = [createFilmLayer(stock.id, {}, { id: `thumb-f-${stock.id}` })];
          }
          renderer.render(r, {
            targetWidth: tw,
            targetHeight: th,
            fullWidth: tw,
            fullHeight: th,
          });
        },
      });
    }

    for (const fx of EFFECTS) {
      tasks.push({
        key: `effect:${fx.id}`,
        render: () => {
          const r = createDefaultRecipe();
          const layer = createEffectLayer(fx.id, {}, { id: `thumb-${fx.id}` });
          r.layers = [layer];
          if (fx.id === 'pixel-sort') {
            const upstream = renderer.readUpstreamPixelsForLayer(r, layer.id, tw, th);
            if (upstream) {
              const sorted = runPixelSort(
                upstream.data,
                tw,
                th,
                toPixelSortParams(layer.effectParams),
                computeResolutionScale(tw, th)
              );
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
      });
    }

    const batchSize = 6;
    for (let i = 0; i < tasks.length; i += batchSize) {
      if (ac.signal.aborted) break;
      const partial: ThumbnailMap = {};
      for (let j = i; j < Math.min(tasks.length, i + batchSize); j++) {
        if (ac.signal.aborted) break;
        const t = tasks[j];
        try {
          t.render();
          partial[t.key] = canvas.toDataURL(mime, 0.78);
        } catch {
          // Skip single thumbnail failure gracefully
        }
      }
      if (!ac.signal.aborted) {
        onBatch(partial);
        await new Promise((r) => setTimeout(r, 8));
      }
    }
  }
}
