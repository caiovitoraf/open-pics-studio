import type { LoadedImageMeta } from '../types/editor';

export const THUMB_MAX_EDGE = 240;
const HEADER_READ_BYTES = 131_072; // 128 KB
const HEIC_DECODE_ERROR =
  'Não foi possível abrir esta foto HEIC neste navegador. Tente enviar como JPEG pela galeria.';

export interface LoadedImageSource {
  meta: LoadedImageMeta;
  /**
   * Compressed source Blob kept for on-demand full-resolution decode during export
   * (avoids pinning ~195 MB decoded 48MP ImageBitmap in mobile RAM during editing).
   * Null for synthetic built-in samples or photos already within proxy dimensions.
   */
  sourceBlob: Blob | null;
  /** Optimized preview bitmap (max 1600px) for locked 60fps on mobile & desktop */
  proxyBitmap: ImageBitmap;
  /** Small thumbnail bitmap (240px) for crisp 2x dock previews */
  thumbBitmap: ImageBitmap;
}

export interface ExportSourceInput {
  sourceBlob?: Blob | null;
  file?: Blob | null;
  fullBitmap?: ImageBitmap | null;
  proxyBitmap?: ImageBitmap | null;
  meta?: { width: number; height: number; name?: string };
  originalWidth?: number;
  originalHeight?: number;
}

let imgSeq = 1;
function nextImageId(): string {
  return `img-${Date.now().toString(36)}-${imgSeq++}`;
}

function isHeicFile(file: Blob, name?: string): boolean {
  if (/heic|heif/i.test(file.type)) return true;
  if (name && /\.hei[cf]$/i.test(name)) return true;
  if ('name' in file && typeof file.name === 'string' && /\.hei[cf]$/i.test(file.name)) {
    return true;
  }
  return false;
}

function computeScaledDims(
  width: number,
  height: number,
  maxEdge: number
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width, height };
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function computeDimsWithinLimits(
  width: number,
  height: number,
  maxDim: number,
  maxArea: number
): { width: number; height: number; scaled: boolean } {
  let w = width;
  let h = height;
  let scaled = false;

  const longest = Math.max(w, h);
  if (Number.isFinite(maxDim) && maxDim > 0 && longest > maxDim) {
    const s = maxDim / longest;
    w = Math.max(1, Math.floor(w * s));
    h = Math.max(1, Math.floor(h * s));
    scaled = true;
  }

  const area = w * h;
  if (Number.isFinite(maxArea) && maxArea > 0 && area > maxArea) {
    const s = Math.sqrt(maxArea / area);
    w = Math.max(1, Math.floor(w * s));
    h = Math.max(1, Math.floor(h * s));
    scaled = true;
  }

  return { width: w, height: h, scaled };
}

function aspectMatches(w1: number, h1: number, w2: number, h2: number): boolean {
  const r1 = w1 / Math.max(1, h1);
  const r2 = w2 / Math.max(1, h2);
  return Math.abs(r1 - r2) <= 0.05;
}

/**
 * EXIF orientation (1–8) from an APP1 payload, or null when the segment is not EXIF
 * (phones also write XMP in APP1, often after the EXIF one; it must not reset the value).
 */
function parseExifOrientation(view: DataView, bytes: Uint8Array, payloadStart: number, segEnd: number): number | null {
  if (payloadStart + 14 > segEnd) return null;
  // Check "Exif\0\0"
  if (
    bytes[payloadStart] !== 0x45 ||
    bytes[payloadStart + 1] !== 0x78 ||
    bytes[payloadStart + 2] !== 0x69 ||
    bytes[payloadStart + 3] !== 0x66 ||
    bytes[payloadStart + 4] !== 0x00 ||
    bytes[payloadStart + 5] !== 0x00
  ) {
    return null;
  }

  const tiffStart = payloadStart + 6;
  if (tiffStart + 8 > segEnd) return 1;

  const b0 = bytes[tiffStart];
  const b1 = bytes[tiffStart + 1];
  let littleEndian: boolean;
  if (b0 === 0x49 && b1 === 0x49) {
    littleEndian = true;
  } else if (b0 === 0x4d && b1 === 0x4d) {
    littleEndian = false;
  } else {
    return 1;
  }

  if (view.getUint16(tiffStart + 2, littleEndian) !== 0x002a) return 1;
  const ifdOffset = view.getUint32(tiffStart + 4, littleEndian);
  const ifdStart = tiffStart + ifdOffset;
  if (ifdStart < tiffStart || ifdStart + 2 > segEnd) return 1;

  const entryCount = Math.min(view.getUint16(ifdStart, littleEndian), 128);
  for (let i = 0; i < entryCount; i++) {
    const entryOffset = ifdStart + 2 + i * 12;
    if (entryOffset + 12 > segEnd) break;
    const tag = view.getUint16(entryOffset, littleEndian);
    if (tag === 0x0112) {
      const type = view.getUint16(entryOffset + 2, littleEndian);
      const count = view.getUint32(entryOffset + 4, littleEndian);
      // SHORT is the standard type; some writers use LONG. The value sits inline either way.
      let val = 0;
      if (type === 3 && count >= 1) val = view.getUint16(entryOffset + 8, littleEndian);
      else if (type === 4 && count >= 1) val = view.getUint32(entryOffset + 8, littleEndian);
      return val >= 1 && val <= 8 ? val : 1;
    }
  }
  return 1;
}

/**
 * Reads image pixel dimensions (applying EXIF orientation for JPEG) from only the first 128 KB
 * of the file header, without decoding pixels into RAM. Supports PNG, JPEG, and WebP.
 * Returns null for unsupported formats (e.g. HEIC) or malformed headers.
 */
export async function readImageDimensions(
  file: Blob
): Promise<{ width: number; height: number } | null> {
  try {
    const slice = file.slice(0, HEADER_READ_BYTES);
    const buf = await slice.arrayBuffer();
    if (buf.byteLength < 12) return null;
    const bytes = new Uint8Array(buf);
    const view = new DataView(buf);

    // 1. PNG (IHDR)
    if (
      bytes.length >= 24 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a &&
      bytes[12] === 0x49 &&
      bytes[13] === 0x48 &&
      bytes[14] === 0x44 &&
      bytes[15] === 0x52
    ) {
      const width = view.getUint32(16, false);
      const height = view.getUint32(20, false);
      return width > 0 && height > 0 ? { width, height } : null;
    }

    // 2. WebP (RIFF....WEBP -> VP8 / VP8L / VP8X)
    if (
      bytes.length >= 30 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      const c0 = bytes[12];
      const c1 = bytes[13];
      const c2 = bytes[14];
      const c3 = bytes[15];

      // 'VP8 ' (lossy)
      if (c0 === 0x56 && c1 === 0x50 && c2 === 0x38 && c3 === 0x20) {
        if (bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
          const width = view.getUint16(26, true) & 0x3fff;
          const height = view.getUint16(28, true) & 0x3fff;
          return width > 0 && height > 0 ? { width, height } : null;
        }
        return null;
      }

      // 'VP8L' (lossless)
      if (c0 === 0x56 && c1 === 0x50 && c2 === 0x38 && c3 === 0x4c) {
        if (bytes[20] === 0x2f) {
          const bits = view.getUint32(21, true);
          const width = (bits & 0x3fff) + 1;
          const height = ((bits >> 14) & 0x3fff) + 1;
          return width > 0 && height > 0 ? { width, height } : null;
        }
        return null;
      }

      // 'VP8X' (extended)
      if (c0 === 0x56 && c1 === 0x50 && c2 === 0x38 && c3 === 0x58) {
        const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
        const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
        return width > 0 && height > 0 ? { width, height } : null;
      }

      return null;
    }

    // 3. JPEG (SOF0/SOF1/SOF2/SOF3 + EXIF orientation)
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
      let offset = 2;
      let orientation = 1;
      let sawExif = false;
      let width = 0;
      let height = 0;

      while (offset + 1 < bytes.length) {
        if (bytes[offset] !== 0xff) break;
        while (offset < bytes.length && bytes[offset] === 0xff) offset++;
        if (offset >= bytes.length) break;

        const marker = bytes[offset++];
        if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
        if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;

        if (offset + 2 > bytes.length) break;
        const segLen = view.getUint16(offset, false);
        if (segLen < 2) break;

        const payloadStart = offset + 2;
        const segEnd = Math.min(bytes.length, offset + segLen);

        if (marker === 0xe1 && payloadStart < segEnd && !sawExif) {
          const parsed = parseExifOrientation(view, bytes, payloadStart, segEnd);
          if (parsed !== null) {
            orientation = parsed;
            sawExif = true;
          }
        } else if (
          (marker === 0xc0 || marker === 0xc1 || marker === 0xc2 || marker === 0xc3) &&
          payloadStart + 5 <= bytes.length
        ) {
          height = view.getUint16(payloadStart + 1, false);
          width = view.getUint16(payloadStart + 3, false);
        }

        if (offset + segLen > bytes.length) break;
        offset += segLen;
      }

      if (width > 0 && height > 0) {
        if (orientation >= 5 && orientation <= 8) {
          return { width: height, height: width };
        }
        return { width, height };
      }
    }

    return null;
  } catch {
    return null;
  }
}

export function disposeImageSource(src: LoadedImageSource | null): void {
  if (!src) return;
  try {
    src.proxyBitmap.close();
  } catch {
    // ignore
  }
  try {
    if (src.thumbBitmap !== src.proxyBitmap) src.thumbBitmap.close();
  } catch {
    // ignore
  }
}

/**
 * Decodes/resizes a source bitmap for export, clamping to both `maxDim` (GPU maxTextureSize)
 * and `maxArea` (e.g. 16 MP on iOS) directly from `file`/`sourceBlob` when possible.
 * Caller MUST call `bitmap.close()` in a `finally` block whenever `shouldClose === true`.
 */
export async function decodeSourceBitmapForExport(
  source: ExportSourceInput,
  maxDim: number,
  maxArea: number
): Promise<{ bitmap: ImageBitmap; shouldClose: boolean }> {
  if (source.fullBitmap) {
    const limits = computeDimsWithinLimits(
      source.fullBitmap.width,
      source.fullBitmap.height,
      maxDim,
      maxArea
    );
    if (!limits.scaled) {
      return { bitmap: source.fullBitmap, shouldClose: false };
    }
    const resized = await createScaledBitmapExact(source.fullBitmap, limits.width, limits.height);
    return { bitmap: resized, shouldClose: resized !== source.fullBitmap };
  }

  const blob = source.sourceBlob ?? source.file ?? null;
  if (!blob) {
    if (!source.proxyBitmap) {
      throw new Error('Fonte de imagem indisponível para exportação.');
    }
    const limits = computeDimsWithinLimits(
      source.proxyBitmap.width,
      source.proxyBitmap.height,
      maxDim,
      maxArea
    );
    if (!limits.scaled) {
      return { bitmap: source.proxyBitmap, shouldClose: false };
    }
    const resized = await createScaledBitmapExact(source.proxyBitmap, limits.width, limits.height);
    return { bitmap: resized, shouldClose: resized !== source.proxyBitmap };
  }

  let origW = source.meta?.width ?? source.originalWidth ?? 0;
  let origH = source.meta?.height ?? source.originalHeight ?? 0;
  if (origW <= 0 || origH <= 0) {
    const dims = await readImageDimensions(blob);
    if (dims) {
      origW = dims.width;
      origH = dims.height;
    }
  }

  if (origW > 0 && origH > 0) {
    const target = computeDimsWithinLimits(origW, origH, maxDim, maxArea);
    if (target.scaled) {
      try {
        const direct = await createImageBitmap(blob, {
          resizeWidth: target.width,
          resizeHeight: target.height,
          resizeQuality: 'high',
          imageOrientation: 'from-image',
          premultiplyAlpha: 'none',
        });
        if (aspectMatches(direct.width, direct.height, origW, origH)) {
          return { bitmap: direct, shouldClose: true };
        }
        direct.close();
      } catch {
        // Fall back to full decode + resize below
      }
    }
  }

  const full = await decodeFullBitmapOnly(blob, source.meta?.name);
  const limits = computeDimsWithinLimits(full.width, full.height, maxDim, maxArea);
  if (!limits.scaled) {
    return { bitmap: full, shouldClose: true };
  }

  try {
    const scaled = await createScaledBitmapExact(full, limits.width, limits.height);
    if (scaled === full) {
      return { bitmap: full, shouldClose: true };
    }
    full.close();
    return { bitmap: scaled, shouldClose: true };
  } catch (err) {
    full.close();
    throw err;
  }
}

/**
 * Resolves the full-resolution ImageBitmap on demand for export.
 * Caller MUST close `bitmap` in a `finally` block when `ownsBitmap === true`.
 */
export async function resolveFullBitmapForExport(
  src: LoadedImageSource
): Promise<{ bitmap: ImageBitmap; ownsBitmap: boolean }> {
  const { bitmap, shouldClose } = await decodeSourceBitmapForExport(
    src,
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY
  );
  return { bitmap, ownsBitmap: shouldClose };
}

async function createScaledBitmapExact(
  source: ImageBitmap | HTMLCanvasElement,
  tw: number,
  th: number
): Promise<ImageBitmap> {
  if (source instanceof ImageBitmap && source.width === tw && source.height === th) {
    return source;
  }

  try {
    return await createImageBitmap(source, {
      resizeWidth: tw,
      resizeHeight: th,
      resizeQuality: 'high',
    });
  } catch {
    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Contexto 2D indisponível para redimensionar a imagem.');
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, 0, 0, tw, th);
      return await createImageBitmap(canvas);
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}

async function createScaledBitmap(
  source: ImageBitmap | HTMLCanvasElement,
  maxEdge: number
): Promise<ImageBitmap> {
  const sw = source.width;
  const sh = source.height;
  const longest = Math.max(sw, sh);
  if (longest <= maxEdge && source instanceof ImageBitmap) {
    return source;
  }
  const { width: tw, height: th } = computeScaledDims(sw, sh, maxEdge);
  return createScaledBitmapExact(source, tw, th);
}

/**
 * Decodes only the full-resolution EXIF-normalized ImageBitmap (used by Batch Export
 * and as a fallback when header-based resized decoding is unavailable).
 */
export async function decodeFullBitmapOnly(file: Blob, name?: string): Promise<ImageBitmap> {
  const isHeic = isHeicFile(file, name);
  try {
    return await createImageBitmap(file, {
      imageOrientation: 'from-image',
      premultiplyAlpha: 'none',
    });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () =>
          reject(new Error(isHeic ? HEIC_DECODE_ERROR : 'Não foi possível decodificar a imagem.'));
        el.src = url;
      });
      return await createImageBitmap(img);
    } catch (err) {
      if (isHeic) {
        throw new Error(HEIC_DECODE_ERROR);
      }
      throw err instanceof Error ? err : new Error('Não foi possível decodificar a imagem.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

export async function loadImageFile(
  file: Blob,
  name = 'photo.png',
  maxProxyEdge = 1600
): Promise<LoadedImageSource> {
  let fullBitmap: ImageBitmap | null = null;
  let proxyBitmap: ImageBitmap | null = null;
  let thumbBitmap: ImageBitmap | null = null;

  try {
    const headerDims = await readImageDimensions(file);

    if (headerDims) {
      try {
        const proxyTarget = computeScaledDims(headerDims.width, headerDims.height, maxProxyEdge);
        const thumbTarget = computeScaledDims(headerDims.width, headerDims.height, THUMB_MAX_EDGE);

        const candidateProxy =
          proxyTarget.width < headerDims.width || proxyTarget.height < headerDims.height
            ? await createImageBitmap(file, {
                resizeWidth: proxyTarget.width,
                resizeHeight: proxyTarget.height,
                resizeQuality: 'high',
                imageOrientation: 'from-image',
                premultiplyAlpha: 'none',
              })
            : await createImageBitmap(file, {
                imageOrientation: 'from-image',
                premultiplyAlpha: 'none',
              });

        if (!aspectMatches(candidateProxy.width, candidateProxy.height, headerDims.width, headerDims.height)) {
          candidateProxy.close();
          throw new Error('Aspect mismatch on resized decode');
        }
        proxyBitmap = candidateProxy;

        try {
          const candidateThumb = await createImageBitmap(file, {
            resizeWidth: thumbTarget.width,
            resizeHeight: thumbTarget.height,
            resizeQuality: 'high',
            imageOrientation: 'from-image',
            premultiplyAlpha: 'none',
          });
          if (aspectMatches(candidateThumb.width, candidateThumb.height, headerDims.width, headerDims.height)) {
            thumbBitmap = candidateThumb;
          } else {
            candidateThumb.close();
            thumbBitmap = await createScaledBitmap(proxyBitmap, THUMB_MAX_EDGE);
          }
        } catch {
          thumbBitmap = await createScaledBitmap(proxyBitmap, THUMB_MAX_EDGE);
        }

        return {
          meta: {
            id: nextImageId(),
            name,
            width: headerDims.width,
            height: headerDims.height,
            proxyWidth: proxyBitmap.width,
            proxyHeight: proxyBitmap.height,
            sizeBytes: file.size,
            type: file.type || 'image/png',
          },
          sourceBlob: file,
          proxyBitmap,
          thumbBitmap,
        };
      } catch {
        try {
          (thumbBitmap as ImageBitmap | null)?.close();
        } catch {
          // ignore
        }
        try {
          (proxyBitmap as ImageBitmap | null)?.close();
        } catch {
          // ignore
        }
        thumbBitmap = null;
        proxyBitmap = null;
      }
    }

    // Fallback: decode full bitmap temporarily, downscale to proxy & thumb, then close fullBitmap immediately
    fullBitmap = await decodeFullBitmapOnly(file, name);
    const fullW = fullBitmap.width;
    const fullH = fullBitmap.height;
    proxyBitmap = await createScaledBitmap(fullBitmap, maxProxyEdge);

    // Release fullBitmap immediately before building thumbBitmap
    const needsOnDemandDecode = proxyBitmap !== fullBitmap;
    if (needsOnDemandDecode) {
      fullBitmap.close();
      fullBitmap = null;
    }

    thumbBitmap = await createScaledBitmap(proxyBitmap, THUMB_MAX_EDGE);

    return {
      meta: {
        id: nextImageId(),
        name,
        width: fullW,
        height: fullH,
        proxyWidth: proxyBitmap.width,
        proxyHeight: proxyBitmap.height,
        sizeBytes: file.size,
        type: file.type || 'image/png',
      },
      sourceBlob: file,
      proxyBitmap,
      thumbBitmap,
    };
  } catch (err) {
    try {
      thumbBitmap?.close();
    } catch {
      // ignore
    }
    try {
      if (proxyBitmap && proxyBitmap !== fullBitmap) proxyBitmap.close();
    } catch {
      // ignore
    }
    try {
      fullBitmap?.close();
    } catch {
      // ignore
    }
    if (isHeicFile(file, name)) {
      throw new Error(HEIC_DECODE_ERROR);
    }
    throw err;
  }
}
