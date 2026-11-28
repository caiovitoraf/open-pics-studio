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

export class ThumbnailGenerator {
  private abortController: AbortController | null = null;
  private activeRenderer: WebGLRenderer | null = null;

  cancel(): void {
    this.abortController?.abort();
    this.abortController = null;
    if (this.activeRenderer) {
      this.activeRenderer.dispose(true);
      this.activeRenderer = null;
    }
  }

  async generateAll(
    thumbBitmap: ImageBitmap,
    onBatch: (partial: ThumbnailMap) => void
  ): Promise<void> {
    this.cancel();
    const ac = new AbortController();
    this.abortController = ac;

    const canvas = document.createElement('canvas');
    const size = 112;
    const aspect = thumbBitmap.width / Math.max(1, thumbBitmap.height);
    const tw = aspect >= 1 ? size : Math.max(48, Math.round(size * aspect));
    const th = aspect >= 1 ? Math.max(48, Math.round(size / aspect)) : size;
    canvas.width = tw;
    canvas.height = th;

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer(canvas, true);
      renderer.uploadSourceImage(thumbBitmap);
      this.activeRenderer = renderer;
    } catch {
      return;
    }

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

    for (const stock of FILM_STOCKS) {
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

    try {
      const batchSize = 4;
      for (let i = 0; i < tasks.length; i += batchSize) {
        if (ac.signal.aborted || this.activeRenderer !== renderer) break;
        const partial: ThumbnailMap = {};
        for (let j = i; j < Math.min(tasks.length, i + batchSize); j++) {
          if (ac.signal.aborted || this.activeRenderer !== renderer) break;
          const t = tasks[j];
          try {
            t.render();
            partial[t.key] = canvas.toDataURL('image/webp', 0.78);
          } catch {
            // Skip single thumbnail failure gracefully
          }
        }
        if (!ac.signal.aborted && this.activeRenderer === renderer) {
          onBatch(partial);
          await new Promise((r) => setTimeout(r, 12));
        }
      }
    } finally {
      if (this.activeRenderer === renderer) {
        renderer.dispose(true);
        this.activeRenderer = null;
      }
    }
  }
}
