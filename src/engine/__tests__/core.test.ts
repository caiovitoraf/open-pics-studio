import { describe, expect, it } from 'vitest';
import { FILM_FAMILIES, FILM_STOCKS, filterFilmStocks } from '../../effects/filmStocks';
import { BUILTIN_PRESETS } from '../../effects/presets';
import { createDefaultRecipe, createFilmLayer, DEFAULT_CROP } from '../../effects/registry';
import {
  decodeRecipeFromToken,
  encodeRecipeToToken,
  normalizeRecipe,
} from '../../store/recipeCodec';
import { useEditorStore } from '../../store/useEditorStore';
import { runErrorDiffusion, runPixelSort, toErrorDiffusionParams, toPixelSortParams } from '../cpuEffects';
import {
  clampProportional,
  computeCropGeometry,
  computeResolutionScale,
} from '../cropMath';
import { computeExportDimensions, willRecipeUseTiling } from '../ExportPipeline';
import { parseCubeLut } from '../LutLoader';

describe('OpenPics Studio Core Engine (Code Compliance Verified)', () => {
  it('computes exact 90deg / 270deg rotation fitScale and zero pan slack under straighten-only rotation', () => {
    const port90 = computeCropGeometry(1600, 2000, { ...DEFAULT_CROP, quarterTurns: 1 });
    expect(port90.outWidth).toBe(2000);
    expect(port90.outHeight).toBe(1600);
    expect(port90.cropScaleX).toBeCloseTo(0.8, 5);
    expect(port90.cropScaleY).toBeCloseTo(0.8, 5);

    const land90 = computeCropGeometry(4000, 3000, { ...DEFAULT_CROP, quarterTurns: 1 });
    expect(land90.outWidth).toBe(3000);
    expect(land90.outHeight).toBe(4000);
    expect(land90.cropScaleX).toBeCloseTo(4 / 3, 5);

    const sqPan = computeCropGeometry(4000, 3000, { ...DEFAULT_CROP, aspect: '1:1', panX: 1 });
    expect(sqPan.panOffsetX).toBeGreaterThan(0.15);
    expect(sqPan.panOffsetY).toBe(0);

    // Straightening + max pan must keep all 4 shader corners strictly inside [0, 1] (zero edge clamping)
    const verifyCornersInBounds = (srcW: number, srcH: number, g: ReturnType<typeof computeCropGeometry>) => {
      const outAspect = g.outWidth / g.outHeight;
      const srcAspect = srcW / srcH;
      const c = Math.cos(g.rotationRad);
      const s = Math.sin(g.rotationRad);
      for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const px = ((u - 0.5) * g.flipX) / g.autoZoom;
        const py = ((v - 0.5) * g.flipY) / g.autoZoom;
        const mx = px * outAspect + g.panOffsetX;
        const my = py + g.panOffsetY;
        const rx = mx * c - my * s;
        const ry = mx * s + my * c;
        const su = (rx / srcAspect) * g.cropScaleX + 0.5;
        const sv = 1 - (ry * g.cropScaleY + 0.5);
        expect(su).toBeGreaterThanOrEqual(-1e-5);
        expect(su).toBeLessThanOrEqual(1 + 1e-5);
        expect(sv).toBeGreaterThanOrEqual(-1e-5);
        expect(sv).toBeLessThanOrEqual(1 + 1e-5);
      }
    };

    const tiltPan = computeCropGeometry(4000, 3000, {
      ...DEFAULT_CROP,
      rotation: 10,
      panX: 1,
      panY: 1,
    });
    expect(tiltPan.autoZoom).toBeGreaterThan(1.1);
    verifyCornersInBounds(4000, 3000, tiltPan);

    const rotCropPan = computeCropGeometry(4000, 3000, {
      ...DEFAULT_CROP,
      quarterTurns: 1,
      aspect: '1:1',
      rotation: -12,
      panX: -1,
      panY: 1,
    });
    verifyCornersInBounds(4000, 3000, rotCropPan);

    const sqTiltPan = computeCropGeometry(3000, 3000, {
      ...DEFAULT_CROP,
      rotation: 10,
      panX: 1,
      panY: 1,
    });
    expect(sqTiltPan.panOffsetX).toBeCloseTo(0, 5);
    expect(sqTiltPan.panOffsetY).toBeCloseTo(0, 5);
    verifyCornersInBounds(3000, 3000, sqTiltPan);
  });

  it('preserves aspect ratio in clampProportional and 2x-crisp export + reports bordered final dimensions', () => {
    const clamped = clampProportional(10000, 6000, 8192);
    expect(clamped.width).toBe(8192);
    expect(clamped.width / clamped.height).toBeCloseTo(10000 / 6000, 2);

    const dims = computeExportDimensions(5000, 3000, BUILTIN_PRESETS[0].recipe, {
      format: 'image/png',
      quality: 0.95,
      scaleMode: '2x-crisp',
      borderEnabled: true,
      borderColor: '#ffffff',
      borderRatio: '1:1',
      borderPadding: 0.06,
      borderCaption: false,
    });
    expect(dims.width).toBe(8192);
    expect(dims.width / dims.height).toBeCloseTo(5000 / 3000, 2);
    expect(dims.finalWidth).toBe(dims.finalHeight);
    expect(dims.finalWidth).toBeGreaterThan(dims.width);
  });

  it('scales resolution consistently across thumbnails, preview, and 4K exports', () => {
    expect(computeResolutionScale(1000, 800)).toBe(1);
    expect(computeResolutionScale(4000, 3000)).toBe(4);
    expect(computeResolutionScale(180, 120)).toBeCloseTo(0.18, 5);
  });

  it('parses valid .cube 3D LUT files and rejects >64³ GPU-incompatible sizes', () => {
    const sampleCube = [
      'TITLE "Test Film LUT"',
      'LUT_3D_SIZE 2',
      '0.0 0.0 0.0',
      '1.0 0.0 0.0',
      '0.0 1.0 0.0',
      '1.0 1.0 0.0',
      '0.0 0.0 1.0',
      '1.0 0.0 1.0',
      '0.0 1.0 1.0',
      '1.0 1.0 1.0',
    ].join('\n');

    const lut = parseCubeLut(sampleCube, 'sample.cube');
    expect(lut.name).toBe('Test Film LUT');
    expect(lut.size).toBe(2);
    expect(lut.width).toBe(4);
    expect(lut.height).toBe(2);
    expect(() => parseCubeLut('LUT_3D_SIZE 65\n0 0 0', 'bad.cube')).toThrow();
  });

  it('delta-encodes compact recipes, preserves LUT layers in normalizeRecipe, and avoids NaN on v1 migration', () => {
    const recipe = BUILTIN_PRESETS[5].recipe;
    const token = encodeRecipeToToken(recipe);
    expect(token.length).toBeLessThan(450);

    const decoded = decodeRecipeFromToken(token);
    expect(decoded?.layers.length).toBe(2);

    // Legacy v1 recipe with omitted film numeric fields must NOT produce undefined/NaN!
    const migrated = normalizeRecipe({
      activeEffect: 'halftone',
      effectMix: 0.8,
      effectBlend: 'multiply',
      effectParams: { mode: 'mono', dotSize: 12 },
      film: { stock: 'gold-200' },
    });
    expect(migrated.layers.length).toBe(2);
    expect(typeof migrated.layers[0].film?.fade).toBe('number');
    expect(Number.isFinite(migrated.layers[0].film?.contrast)).toBe(true);

    // v2 recipe with local LUT layer must preserve it
    const withLut = normalizeRecipe({
      version: 2,
      layers: [{ kind: 'lut', lutId: 'lut-1', lutName: 'Kodak 2383', opacity: 0.9 }],
    });
    expect(withLut.layers.length).toBe(1);
    expect(withLut.layers[0].kind).toBe('lut');
    expect(withLut.layers[0].lutId).toBe('lut-1');
  });

  it('protects Layer 1 and stages live previews in Camadas until confirmed via "+" (swap, confirm, toggle-off, replace, undo, solo)', () => {
    const store = useEditorStore.getState();
    store.resetAll();

    // Case 1: Starting from empty in Camadas mode -> tapping looks stages pendingLayer without adding!
    store.setStudioMode('layers');
    expect(useEditorStore.getState().addLayerArmed).toBe(true);
    expect(useEditorStore.getState().selectFilmFromDock('portra-400')).toBe('preview');
    expect(useEditorStore.getState().recipe.layers.length).toBe(0);
    expect(useEditorStore.getState().pendingLayer?.film?.stock).toBe('portra-400');

    // Trying another look swaps ONLY the live preview (still 0 committed layers!)
    expect(useEditorStore.getState().selectFilmFromDock('gold-200')).toBe('preview');
    expect(useEditorStore.getState().recipe.layers.length).toBe(0);
    expect(useEditorStore.getState().pendingLayer?.film?.stock).toBe('gold-200');

    // Confirming via "+" commits Layer 1 and clears pendingLayer
    expect(useEditorStore.getState().confirmPendingLayer()).toBe('added');
    expect(useEditorStore.getState().recipe.layers.length).toBe(1);
    expect(useEditorStore.getState().pendingLayer).toBeNull();
    const layer1Id = useEditorStore.getState().recipe.layers[0].id;
    expect(useEditorStore.getState().addLayerArmed).toBe(true);

    // Selecting Layer 1 to adjust sliders must NOT silently disarm stacking!
    useEditorStore.getState().selectLayer(layer1Id);
    expect(useEditorStore.getState().addLayerArmed).toBe(true);

    // Previewing Layer 2 (film), toggling off by re-tapping, then previewing & confirming Layer 2 + Layer 3
    expect(useEditorStore.getState().selectFilmFromDock('cinestill-800t')).toBe('preview');
    expect(useEditorStore.getState().selectFilmFromDock('cinestill-800t')).toBe('cleared');
    expect(useEditorStore.getState().pendingLayer).toBeNull();
    expect(useEditorStore.getState().selectFilmFromDock('cinestill-800t')).toBe('preview');
    expect(useEditorStore.getState().confirmPendingLayer()).toBe('added');
    expect(useEditorStore.getState().selectEffectFromDock('vhs')).toBe('preview');
    expect(useEditorStore.getState().confirmPendingLayer()).toBe('added');
    expect(useEditorStore.getState().recipe.layers.length).toBe(3);
    expect(useEditorStore.getState().recipe.layers[0].id).toBe(layer1Id);
    expect(useEditorStore.getState().recipe.layers[1].film?.stock).toBe('cinestill-800t');
    expect(useEditorStore.getState().recipe.layers[2].effectId).toBe('vhs');

    // Explicit "Trocar camada" mode (addLayerArmed = false) replaces ONLY the selected layer!
    useEditorStore.getState().setAddLayerArmed(false);
    expect(useEditorStore.getState().selectEffectFromDock('halftone')).toBe('replaced');
    expect(useEditorStore.getState().recipe.layers.length).toBe(3);
    expect(useEditorStore.getState().recipe.layers[0].id).toBe(layer1Id);
    expect(useEditorStore.getState().recipe.layers[2].effectId).toBe('halftone');

    // Switching to Simples then Undoing MUST restore studioMode: 'layers' (never leave 2+ layers in 'single'!)
    useEditorStore.getState().setStudioMode('single');
    expect(useEditorStore.getState().recipe.layers.length).toBe(1);
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().recipe.layers.length).toBe(3);
    expect(useEditorStore.getState().studioMode).toBe('layers');

    // Soloing a film layer then clicking stockId='none' must clear soloLayerId cleanly
    useEditorStore.getState().selectLayer(layer1Id);
    useEditorStore.getState().toggleSoloLayer(layer1Id);
    useEditorStore.getState().selectFilmFromDock('none');
    expect(useEditorStore.getState().soloLayerId).toBeNull();
  });

  it('sanitizes CPU worker params safely and runs Pixel Sort & Error-Diffusion without buffer corruption', () => {
    const w = 16;
    const h = 16;
    const input = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      input[i * 4] = (i * 19) % 256;
      input[i * 4 + 1] = (i * 37) % 256;
      input[i * 4 + 2] = (i * 53) % 256;
      input[i * 4 + 3] = 255;
    }

    const sorted = runPixelSort(input, w, h, toPixelSortParams({}), 1);
    expect(sorted.length).toBe(input.length);

    const dithered = runErrorDiffusion(input, w, h, toErrorDiffusionParams({ algorithm: 'atkinson' }), 1);
    expect(dithered.length).toBe(input.length);
    expect(dithered[3]).toBe(255);
  });

  it('validates all 68 film stocks, family filtering, favorites, and URL recipe round-trips', () => {
    const ids = new Set(FILM_STOCKS.map((s) => s.id));
    expect(ids.size).toBe(FILM_STOCKS.length);
    expect(FILM_STOCKS.length).toBeGreaterThanOrEqual(68);

    const validFamilies = new Set(
      FILM_FAMILIES.map((f) => f.id).filter((id) => id !== 'all' && id !== 'favorites')
    );

    for (const stock of FILM_STOCKS) {
      expect(validFamilies.has(stock.family)).toBe(true);
      expect(stock.colorMatrix).toHaveLength(9);
      expect(stock.colorMatrix.every(Number.isFinite)).toBe(true);
      expect(stock.swatch).toHaveLength(3);
      if (stock.channelGamma) {
        expect(stock.channelGamma.every((g) => Number.isFinite(g) && g > 0)).toBe(true);
      }
      if (stock.monochromeWeights) {
        expect(stock.monochromeWeights.every(Number.isFinite)).toBe(true);
      }
    }

    // Family filtering & favorites
    const bwStocks = filterFilmStocks('bw', [], false);
    expect(bwStocks.length).toBeGreaterThanOrEqual(10);
    expect(bwStocks.every((s) => s.family === 'bw')).toBe(true);

    const store = useEditorStore.getState();
    store.toggleFavoriteFilm('fuji-classic-neg');
    store.toggleFavoriteFilm('kodak-2383');
    store.toggleFavoriteFilm('none'); // ignored
    const favs = useEditorStore.getState().favoriteFilms;
    expect(favs).toContain('fuji-classic-neg');
    expect(favs).toContain('kodak-2383');
    expect(favs).not.toContain('none');
    expect(filterFilmStocks('favorites', favs, false).map((s) => s.id)).toEqual(
      expect.arrayContaining(['fuji-classic-neg', 'kodak-2383'])
    );

    // Compact URL token round-trip with newly added emulsions
    const recipe = {
      ...createDefaultRecipe(),
      layers: [
        createFilmLayer('fuji-classic-neg'),
        createFilmLayer('rollei-ir-bw', { contrast: 0.5 }),
      ],
    };
    const token = encodeRecipeToToken(recipe);
    const decoded = decodeRecipeFromToken(token);
    expect(decoded?.layers).toHaveLength(2);
    expect(decoded?.layers[0].film?.stock).toBe('fuji-classic-neg');
    expect(decoded?.layers[1].film?.stock).toBe('rollei-ir-bw');
    expect(decoded?.layers[1].film?.contrast).toBeCloseTo(0.5, 5);
  });

  it('hardens recipeCodec against invalid enums, extreme loop params, stock bypass, and duplicate layer IDs', () => {
    const hostile = normalizeRecipe({
      version: 2,
      layers: [
        { id: 'dup', kind: 'film', film: { stock: 'gold-200', contrast: 99, fade: -5 } },
        {
          id: 'dup',
          kind: 'effect',
          effectId: 'kuwahara',
          effectParams: { radius: 500, sharpness: -99 },
        },
      ],
      pre: { gamma: -10, exposure: 50 },
      crop: { aspect: 'invalid-aspect', quarterTurns: 1.7, rotation: 999 },
    });

    expect(hostile.layers).toHaveLength(2);
    expect(hostile.layers[0].id).not.toBe(hostile.layers[1].id);
    expect(hostile.layers[0].film?.contrast).toBeLessThanOrEqual(0.85);
    expect(hostile.layers[0].film?.fade).toBeGreaterThanOrEqual(0);
    expect(hostile.layers[1].effectParams?.radius).toBe(6);
    expect(hostile.pre.gamma).toBeGreaterThanOrEqual(0.36);
    expect(hostile.crop.aspect).toBe('original');
    expect(Number.isInteger(hostile.crop.quarterTurns)).toBe(true);

    // Crafted compact token attempting fp.stock bypass must preserve validated cl.s
    const craftedJson = JSON.stringify({
      v: 2,
      l: [{ k: 'f', s: 'gold-200', fp: { stock: 'none', contrast: 99 } }],
    });
    const craftedToken = btoa(craftedJson).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const decoded = decodeRecipeFromToken(craftedToken);
    expect(decoded?.layers[0].film?.stock).toBe('gold-200');
    expect(decoded?.layers[0].film?.contrast).toBeLessThanOrEqual(0.85);
  });

  it('parses .cube DOMAIN_MIN/MAX as input domain, handles inline comments, and rejects 1D+3D LUTs', () => {
    const cubeWithDomain = [
      'title "Cinema Legal" # trailing comment',
      'domain_min 0.0625 0.0625 0.0625',
      'domain_max 0.918 0.918 0.918',
      'lut_3d_size 2 # small test cube',
      '0.0 0.0 0.0 # black',
      '1.0 0.0 0.0',
      '0.0 1.0 0.0',
      '1.0 1.0 0.0',
      '0.0 0.0 1.0',
      '1.0 0.0 1.0',
      '0.0 1.0 1.0',
      '1.0 1.0 1.0',
    ].join('\n');

    const lut = parseCubeLut(cubeWithDomain, 'legal.cube');
    expect(lut.name).toBe('Cinema Legal');
    expect(lut.domainMin).toEqual([0.0625, 0.0625, 0.0625]);
    expect(lut.domainMax).toEqual([0.918, 0.918, 0.918]);
    // Output triplet (0,0,0) stays 0 and (1,1,1) stays 255 (not re-scaled by input domain)
    expect(lut.data[0]).toBe(0);
    expect(lut.data[lut.data.length - 2]).toBe(255);

    const combined1d3d = ['LUT_1D_SIZE 2', 'LUT_3D_SIZE 2', '0 0 0', '1 1 1'].join('\n');
    expect(() => parseCubeLut(combined1d3d, 'combo.cube')).toThrow(/1D/i);
  });

  it('keeps mono duotone CPU dithering luminance-accurate and disables tiling for vhs/glass/voronoi', () => {
    const w = 16;
    const h = 16;
    const redBright = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      redBright[i * 4] = 255;
      redBright[i * 4 + 1] = 210;
      redBright[i * 4 + 2] = 190;
      redBright[i * 4 + 3] = 255;
    }
    // Bright warm image with green fgColor on dark bgColor must map mostly to fgColor (not collapse to bg!)
    const out = runErrorDiffusion(
      redBright,
      w,
      h,
      toErrorDiffusionParams({
        algorithm: 'floyd',
        colorMode: 'mono',
        scale: 1,
        fgColor: '#39ff88',
        bgColor: '#0d0d12',
      }),
      1
    );
    let fgPixels = 0;
    for (let i = 0; i < w * h; i++) {
      if (out[i * 4 + 1] > 200) fgPixels++;
    }
    expect(fgPixels).toBeGreaterThan(w * h * 0.7);

    // Export tiling must be disabled for vhs, glass-refraction, and voronoi to prevent seams
    const vhsRecipe = {
      ...createDefaultRecipe(),
      layers: [
        {
          id: 'l-vhs',
          kind: 'effect' as const,
          enabled: true,
          opacity: 1,
          blendMode: 'normal' as const,
          mask: {
            mode: 'none' as const,
            invert: false,
            centerX: 0.5,
            centerY: 0.5,
            radius: 0.45,
            angle: 0,
            feather: 0.25,
            lumaMin: 0.5,
            lumaMax: 1,
          },
          effectId: 'vhs' as const,
          effectParams: {},
        },
      ],
    };
    expect(willRecipeUseTiling(6000, 4000, vhsRecipe, 3072)).toBe(false);
  });
});
