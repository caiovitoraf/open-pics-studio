import { runErrorDiffusion, runPixelSort } from './cpuEffects';
import type { ErrorDiffusionParams, PixelSortParams } from './cpuParams';

export type WorkerRequest =
  | {
      id: number;
      kind: 'pixel-sort';
      width: number;
      height: number;
      resScale: number;
      buffer: ArrayBuffer;
      params: PixelSortParams;
    }
  | {
      id: number;
      kind: 'error-diffusion';
      width: number;
      height: number;
      resScale: number;
      buffer: ArrayBuffer;
      params: ErrorDiffusionParams;
    };

export interface WorkerResponse {
  id: number;
  width: number;
  height: number;
  buffer: ArrayBuffer;
  error?: string;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    const input = new Uint8ClampedArray(req.buffer);
    const output =
      req.kind === 'pixel-sort'
        ? runPixelSort(input, req.width, req.height, req.params, req.resScale)
        : runErrorDiffusion(input, req.width, req.height, req.params, req.resScale);

    const outBuffer = output.buffer as ArrayBuffer;
    const resp: WorkerResponse = {
      id: req.id,
      width: req.width,
      height: req.height,
      buffer: outBuffer,
    };
    (self as unknown as Worker).postMessage(resp, [outBuffer]);
  } catch (err) {
    const resp: WorkerResponse = {
      id: req.id,
      width: req.width,
      height: req.height,
      buffer: new ArrayBuffer(0),
      error: err instanceof Error ? err.message : 'Erro interno no worker CPU.',
    };
    (self as unknown as Worker).postMessage(resp);
  }
};
