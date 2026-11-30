export interface ParsedLut3D {
  name: string;
  size: number;
  /** Flattened RGBA Uint8Array laid out in native WebGL2 TEXTURE_3D order (R fastest, then G, then B) */
  data: Uint8Array;
  width: number;
  height: number;
  /** Layout tag: '3d' for native TEXTURE_3D, undefined/'2d' for legacy IndexedDB records */
  layout: '3d';
  /** Adobe .cube input coordinate domain */
  domainMin: [number, number, number];
  domainMax: [number, number, number];
}

/**
 * Streaming parser for industry-standard Adobe .cube 3D LUT files (up to 65³+).
 * Writes directly into a pre-allocated RGBA Uint8Array in native WebGL2 TEXTURE_3D order
 * (R fastest, G middle, B slices) without allocating intermediate per-line triplet arrays.
 */
export const MAX_CUBE_TEXT_BYTES = 24 * 1024 * 1024; // 24 MB ceiling (covers 65³ DaVinci/Premiere LUTs)

export function parseCubeLut(text: string, fileName: string): ParsedLut3D {
  if (text.length > MAX_CUBE_TEXT_BYTES) {
    throw new Error('Arquivo .cube excede o limite de 24 MB.');
  }

  let size = 0;
  let lut1DSize = 0;
  let title = fileName.replace(/\.cube$/i, '').slice(0, 80);
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];

  let data: Uint8Array | null = null;
  let expected = 0;
  let count = 0;
  let pendingTriplets: number[] | null = null;

  const len = text.length;
  let pos = 0;

  while (pos < len) {
    let nl = text.indexOf('\n', pos);
    if (nl === -1) nl = len;
    let lineEnd = nl;
    if (lineEnd > pos && text.charCodeAt(lineEnd - 1) === 13) lineEnd--;

    // Strip inline comments (# ...)
    const hashIdx = text.indexOf('#', pos);
    if (hashIdx !== -1 && hashIdx < lineEnd) {
      lineEnd = hashIdx;
    }

    const line = text.slice(pos, lineEnd).trim();
    pos = nl + 1;
    if (!line) continue;

    const firstChar = line.charCodeAt(0);
    // Quick check for header keywords (ASCII letter)
    if ((firstChar >= 65 && firstChar <= 90) || (firstChar >= 97 && firstChar <= 122)) {
      const upper = line.toUpperCase();
      if (upper.startsWith('TITLE')) {
        const m = line.match(/TITLE\s+"?([^"]+)"?/i);
        if (m?.[1]) title = m[1].trim().slice(0, 80);
        continue;
      }
      if (upper.startsWith('LUT_1D_SIZE')) {
        const val = parseInt(line.split(/\s+/)[1], 10);
        if (Number.isFinite(val) && val > 0) lut1DSize = val;
        continue;
      }
      if (upper.startsWith('LUT_3D_SIZE')) {
        const val = parseInt(line.split(/\s+/)[1], 10);
        if (!Number.isFinite(val) || val < 2 || val > 129) {
          throw new Error('LUT_3D_SIZE inválido (suportado entre 2 e 129).');
        }
        size = val;
        expected = size * size * size;
        data = new Uint8Array(expected * 4);
        if (pendingTriplets && pendingTriplets.length > 0) {
          for (let i = 0; i + 2 < pendingTriplets.length && count < expected; i += 3) {
            const off = count * 4;
            data[off] = Math.round(Math.min(1, Math.max(0, pendingTriplets[i])) * 255);
            data[off + 1] = Math.round(Math.min(1, Math.max(0, pendingTriplets[i + 1])) * 255);
            data[off + 2] = Math.round(Math.min(1, Math.max(0, pendingTriplets[i + 2])) * 255);
            data[off + 3] = 255;
            count++;
          }
          pendingTriplets = null;
        }
        continue;
      }
      if (upper.startsWith('DOMAIN_MIN')) {
        const parts = line.split(/\s+/).slice(1).map(Number);
        if (parts.length >= 3 && parts.slice(0, 3).every((n) => Number.isFinite(n))) {
          domainMin = [parts[0], parts[1], parts[2]];
        }
        continue;
      }
      if (upper.startsWith('DOMAIN_MAX')) {
        const parts = line.split(/\s+/).slice(1).map(Number);
        if (parts.length >= 3 && parts.slice(0, 3).every((n) => Number.isFinite(n))) {
          domainMax = [parts[0], parts[1], parts[2]];
        }
        continue;
      }
      continue;
    }

    const parts = line.split(/\s+/);
    if (parts.length >= 3) {
      const r = Number(parts[0]);
      const g = Number(parts[1]);
      const b = Number(parts[2]);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        if (data) {
          if (count < expected) {
            const off = count * 4;
            data[off] = Math.round(Math.min(1, Math.max(0, r)) * 255);
            data[off + 1] = Math.round(Math.min(1, Math.max(0, g)) * 255);
            data[off + 2] = Math.round(Math.min(1, Math.max(0, b)) * 255);
            data[off + 3] = 255;
          }
          count++;
        } else {
          if (!pendingTriplets) pendingTriplets = [];
          pendingTriplets.push(r, g, b);
        }
      }
    }
  }

  if (lut1DSize > 0) {
    throw new Error(
      'LUTs 1D ou combinadas 1D+3D não são suportadas; exporte uma 3D LUT .cube pura (ex.: 33³ ou 65³).'
    );
  }
  if (!size || !data) {
    throw new Error('Arquivo .cube não contém LUT_3D_SIZE (apenas 3D LUTs são suportadas).');
  }
  if (count !== expected) {
    throw new Error(
      `LUT inválida: esperado exatamente ${expected} entradas (${size}³), encontrado ${count}.`
    );
  }

  for (let c = 0; c < 3; c++) {
    if (!(domainMax[c] > domainMin[c])) {
      domainMin[c] = 0;
      domainMax[c] = 1;
    }
  }

  return {
    name: title,
    size,
    data,
    width: size * size,
    height: size,
    layout: '3d',
    domainMin,
    domainMax,
  };
}
