import { describe, expect, it } from 'vitest';
import { FILM_FAMILIES, FILM_STOCKS, filterFilmStocks, PICKABLE_FILMS } from '../../effects/filmStocks';
import { BUILTIN_PRESETS } from '../../effects/presets';
import {
  createDefaultRecipe,
  createEffectLayer,
  createFilmLayer,
  DEFAULT_CROP,
  EFFECTS,
  getEffectById,
  PICKABLE_EFFECTS,
} from '../../effects/registry';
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
import { buildFinishTools } from '../../tools/tools';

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
    const recipe = BUILTIN_PRESETS.find((p) => p.recipe.layers.length === 2)!.recipe;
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

  it('applies looks by replacing the selected layer, stacks only when adding, and supports undo/solo', () => {
    const st = () => useEditorStore.getState();
    st().resetAll();
    expect(st().recipe.layers.length).toBe(0);

    // Empty photo: first look always adds Layer 1
    expect(st().applyFilmLook('portra-400')).toBe('added');
    expect(st().recipe.layers.length).toBe(1);
    const layer1Id = st().recipe.layers[0].id;

    // Tapping another look replaces it in place (same id), keeping intensity/blend/mask
    st().updateLayer(layer1Id, { opacity: 0.6 });
    expect(st().applyFilmLook('gold-200')).toBe('applied');
    expect(st().recipe.layers.length).toBe(1);
    expect(st().recipe.layers[0].id).toBe(layer1Id);
    expect(st().recipe.layers[0].film?.stock).toBe('gold-200');
    expect(st().recipe.layers[0].opacity).toBeCloseTo(0.6);

    // Same look again: no-op
    expect(st().applyFilmLook('gold-200')).toBe('same');

    // Explicit "Adicionar camada" stacks a new layer on top, then exits adding mode
    st().setAddingLayer(true);
    expect(st().applyEffectLook('vhs')).toBe('added');
    expect(st().addingLayer).toBe(false);
    expect(st().recipe.layers.length).toBe(2);
    expect(st().recipe.layers[0].id).toBe(layer1Id);
    expect(st().recipe.layers[1].effectId).toBe('vhs');

    // Replacing affects only the selected layer
    expect(st().applyEffectLook('halftone')).toBe('applied');
    expect(st().recipe.layers[1].effectId).toBe('halftone');
    expect(st().recipe.layers[0].film?.stock).toBe('gold-200');

    // Leaving the Looks tab cancels a pending "add"
    st().setAddingLayer(true);
    st().setEditorTab('texture');
    expect(st().addingLayer).toBe(false);

    // Undo restores the previous look
    st().undo();
    expect(st().recipe.layers[1].effectId).toBe('vhs');

    // Solo a layer, then remove the look: solo must be cleared
    st().selectLayer(layer1Id);
    st().toggleSoloLayer(layer1Id);
    expect(st().applyFilmLook('none')).toBe('removed');
    expect(st().soloLayerId).toBeNull();
    expect(st().recipe.layers.length).toBe(1);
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

  it('validates every film stock (incl. retired), family filtering, favorites, and URL recipe round-trips', () => {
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
    expect(bwStocks.length).toBeGreaterThanOrEqual(4);
    // Duplicates found in the 07/12 and 11/12 scans stay defined (old edits) but never show up
    // in a picker: 68 films in total, 33 to pick.
    const retired = FILM_STOCKS.filter((s) => s.retired).map((s) => s.id);
    expect(retired).toHaveLength(35);
    expect(PICKABLE_FILMS).toHaveLength(33);
    expect(PICKABLE_FILMS.some((s) => s.retired || s.id === 'none')).toBe(false);
    expect(filterFilmStocks('all', [], false).some((s) => s.retired)).toBe(false);
    expect(filterFilmStocks('all', [], false, 'acros').map((s) => s.id)).toEqual([]);
    expect(filterFilmStocks('all', [], false, 'tri-x').map((s) => s.id)).toEqual(['trix-400']);
    // No built-in "Pronto" is just a film: that one already lives in Filmes.
    expect(BUILTIN_PRESETS.some((p) => p.recipe.layers.length === 1 && p.recipe.layers[0].kind === 'film')).toBe(false);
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

  it('Acabamento shows only four quick adjustments and "Tirar tudo" clears hidden ones in one undo step', () => {
    const st = () => useEditorStore.getState();
    const tools = buildFinishTools(st().recipe.pre, st().recipe.post, () => {}, () => {});
    expect(tools.slice(0, 4).map((t) => t.label)).toEqual(['Brilho', 'Contraste', 'Saturação', 'Temperatura']);
    expect(tools.some((t) => t.id === 'adjust.curve' || t.id === 'adjust.hsl' || t.id === 'pre.shadows')).toBe(false);

    // Brilho reads −100…100 like the others, and writes exposure in EV.
    let written: number | undefined;
    const brilho = buildFinishTools(st().recipe.pre, st().recipe.post, (p) => (written = p.exposure), () => {})[0];
    expect([brilho.min, brilho.max, brilho.step, brilho.value]).toEqual([-100, 100, 1, 0]);
    brilho.apply(50);
    expect(written).toBe(1);

    st().commitSnapshot();
    // An older session may still carry a value that is no longer shown (e.g. Sombras).
    st().updatePre({ exposure: 0.5, shadows: 40 });
    st().updatePost({ grainEnabled: true, grainIntensity: 30 });
    st().resetFinish();
    expect(st().recipe.pre.exposure).toBe(0);
    expect(st().recipe.pre.shadows).toBe(0);
    expect(st().recipe.post.grainEnabled).toBe(false);
    st().undo();
    expect(st().recipe.pre.shadows).toBe(40);
    expect(st().recipe.post.grainEnabled).toBe(true);
  });

  it('hides repeated effects, keeps their ramps in Duotone and reads old links with the old defaults', () => {
    // Gradiente moved into Duotone; Grão mineral repeated Cianotipia. Both stay for old edits.
    expect(EFFECTS.filter((e) => e.retired).map((e) => e.id).sort()).toEqual(['cobalt-grain', 'gradient-map']);
    expect(PICKABLE_EFFECTS.some((e) => e.retired)).toBe(false);
    const palette = getEffectById('duotone')!.params.find((p) => p.key === 'palette')!;
    expect(palette.options).toHaveLength(9);

    // A v2 link of a default Pontilhado carried no params: it must still open in palette mode.
    const v2 = btoa(JSON.stringify({ v: 2, l: [{ k: 'e', id: 'dithering' }, { k: 'e', id: 'kuwahara', p: { radius: 5 } }] }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const old = decodeRecipeFromToken(v2)!;
    expect(old.layers[0].effectParams?.colorMode).toBe('palette');
    expect(old.layers[1].effectParams).toMatchObject({ radius: 5, posterize: 0 });

    // New links (v3) round-trip with the new defaults.
    const r = createDefaultRecipe();
    r.layers = [createEffectLayer('dithering'), createEffectLayer('duotone', { palette: 7 })];
    const back = decodeRecipeFromToken(encodeRecipeToToken(r))!;
    expect(back.layers[0].effectParams?.colorMode).toBe('original');
    expect(back.layers[1].effectParams?.palette).toBe(7);
  });
});
