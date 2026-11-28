export interface ParsedLut3D {
  name: string;
  size: number;
  /** Flattened RGBA Uint8Array laid out as (size * size) width x size height strip */
  data: Uint8Array;
  width: number;
  height: number;
}

/**
 * Parses an industry-standard .cube 3D LUT file into a 2D texture strip (size*size x size)
 * suitable for fast trilinear lookup in WebGL2 fragment shaders.
 */
const MAX_CUBE_TEXT_BYTES = 20 * 1024 * 1024; // 20 MB ceiling (64³ LUTs are ~7–9 MB)

export function parseCubeLut(text: string, fileName: string): ParsedLut3D {
  if (text.length > MAX_CUBE_TEXT_BYTES) {
    throw new Error('Arquivo .cube excede o limite de 20 MB.');
  }
  const lines = text.split(/\r?\n/);
  let size = 0;
  let title = fileName.replace(/\.cube$/i, '').slice(0, 80);
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const triplets: [number, number, number][] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('TITLE')) {
      const m = line.match(/TITLE\s+"?([^"]+)"?/i);
      if (m?.[1]) title = m[1].trim().slice(0, 80);
      continue;
    }
    if (line.startsWith('LUT_3D_SIZE')) {
      const val = parseInt(line.split(/\s+/)[1], 10);
      if (!Number.isFinite(val) || val < 2 || val > 64) {
        throw new Error('LUT_3D_SIZE inválido (suportado entre 2 e 64 para compatibilidade GPU).');
      }
      size = val;
      continue;
    }
    if (line.startsWith('DOMAIN_MIN')) {
      const parts = line.split(/\s+/).slice(1).map(Number);
      if (parts.length >= 3 && parts.slice(0, 3).every((n) => Number.isFinite(n))) {
        domainMin = [parts[0], parts[1], parts[2]];
      }
      continue;
    }
    if (line.startsWith('DOMAIN_MAX')) {
      const parts = line.split(/\s+/).slice(1).map(Number);
      if (parts.length >= 3 && parts.slice(0, 3).every((n) => Number.isFinite(n))) {
        domainMax = [parts[0], parts[1], parts[2]];
      }
      continue;
    }
    if (/^[A-Z_]+/.test(line)) continue;

    const parts = line.split(/\s+/).map(Number);
    if (parts.length >= 3 && parts.every((n) => Number.isFinite(n))) {
      triplets.push([parts[0], parts[1], parts[2]]);
    }
  }

  if (!size) {
    throw new Error('Arquivo .cube não contém LUT_3D_SIZE (apenas 3D LUTs são suportadas).');
  }
  const expected = size * size * size;
  if (triplets.length < expected) {
    throw new Error(`LUT incompleta: esperado ${expected} entradas, encontrado ${triplets.length}.`);
  }

  // .cube iterates R fastest, then G, then B.
  // Layout into 2D strip: width = size * size (slice B * size + R), height = size (G)
  const width = size * size;
  const height = size;
  const data = new Uint8Array(width * height * 4);
  const rangeR = domainMax[0] - domainMin[0] || 1;
  const rangeG = domainMax[1] - domainMin[1] || 1;
  const rangeB = domainMax[2] - domainMin[2] || 1;

  let idx = 0;
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const [vr, vg, vb] = triplets[idx++];
        const nr = Math.min(1, Math.max(0, (vr - domainMin[0]) / rangeR));
        const ng = Math.min(1, Math.max(0, (vg - domainMin[1]) / rangeG));
        const nb = Math.min(1, Math.max(0, (vb - domainMin[2]) / rangeB));
        const px = b * size + r;
        const py = g;
        const offset = (py * width + px) * 4;
        data[offset] = Math.round(nr * 255);
        data[offset + 1] = Math.round(ng * 255);
        data[offset + 2] = Math.round(nb * 255);
        data[offset + 3] = 255;
      }
    }
  }

  return { name: title, size, data, width, height };
}
