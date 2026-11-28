export interface ParsedLut3D {
  name: string;
  size: number;
  /** Flattened RGBA Uint8Array laid out as (size * size) width x size height strip */
  data: Uint8Array;
  width: number;
  height: number;
  /** Adobe .cube input coordinate domain */
  domainMin: [number, number, number];
  domainMax: [number, number, number];
}

/**
 * Parses an industry-standard Adobe .cube 3D LUT file into a 2D texture strip (size*size x size)
 * suitable for fast trilinear lookup in WebGL2 fragment shaders.
 */
const MAX_CUBE_TEXT_BYTES = 20 * 1024 * 1024; // 20 MB ceiling (64³ LUTs are ~7–9 MB)

export function parseCubeLut(text: string, fileName: string): ParsedLut3D {
  if (text.length > MAX_CUBE_TEXT_BYTES) {
    throw new Error('Arquivo .cube excede o limite de 20 MB.');
  }
  const lines = text.split(/\r?\n/);
  let size = 0;
  let lut1DSize = 0;
  let title = fileName.replace(/\.cube$/i, '').slice(0, 80);
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const triplets: [number, number, number][] = [];

  for (const raw of lines) {
    // Strip inline comments (# ...) and trim
    const hashIdx = raw.indexOf('#');
    const line = (hashIdx >= 0 ? raw.slice(0, hashIdx) : raw).trim();
    if (!line) continue;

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
      if (!Number.isFinite(val) || val < 2 || val > 64) {
        throw new Error('LUT_3D_SIZE inválido (suportado entre 2 e 64 para compatibilidade GPU).');
      }
      size = val;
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
    if (/^[A-Z_]+/i.test(line)) continue;

    const parts = line.split(/\s+/).map(Number);
    if (parts.length >= 3 && parts.slice(0, 3).every((n) => Number.isFinite(n))) {
      triplets.push([parts[0], parts[1], parts[2]]);
    }
  }

  if (lut1DSize > 0) {
    throw new Error(
      'LUTs 1D ou combinadas 1D+3D não são suportadas; exporte uma 3D LUT .cube pura (ex.: 33³).'
    );
  }
  if (!size) {
    throw new Error('Arquivo .cube não contém LUT_3D_SIZE (apenas 3D LUTs são suportadas).');
  }
  const expected = size * size * size;
  if (triplets.length !== expected) {
    throw new Error(
      `LUT inválida: esperado exatamente ${expected} entradas (${size}³), encontrado ${triplets.length}.`
    );
  }

  // Ensure valid input domain (Adobe .cube spec: DOMAIN_MIN/MAX define input coordinate domain)
  for (let c = 0; c < 3; c++) {
    if (!(domainMax[c] > domainMin[c])) {
      domainMin[c] = 0;
      domainMax[c] = 1;
    }
  }

  // .cube iterates R fastest, then G, then B.
  // Output RGB triplets are stored directly in [0, 1]; DOMAIN_MIN/MAX remap input coordinates in GLSL.
  const width = size * size;
  const height = size;
  const data = new Uint8Array(width * height * 4);

  let idx = 0;
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const [vr, vg, vb] = triplets[idx++];
        const nr = Math.min(1, Math.max(0, vr));
        const ng = Math.min(1, Math.max(0, vg));
        const nb = Math.min(1, Math.max(0, vb));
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

  return { name: title, size, data, width, height, domainMin, domainMax };
}
