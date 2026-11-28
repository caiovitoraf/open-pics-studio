import { describe, expect, it } from 'vitest';
import { BUILTIN_PRESETS } from '../../effects/presets';
import { DEFAULT_CROP } from '../../effects/registry';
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
import { computeExportDimensions } from '../ExportPipeline';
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

  it('protects Layer 1 when entering Camadas mode, browsing Layer 2 filters, undoing, or removing soloed film', () => {
    const store = useEditorStore.getState();
    store.resetAll();
    store.setStudioMode('single');
    store.selectFilmFromDock('gold-200');
    const layer1Id = useEditorStore.getState().recipe.layers[0].id;

    // Entering Camadas with 1 layer auto-arms Layer 2 creation so browsing never overwrites Layer 1!
    useEditorStore.getState().setStudioMode('layers');
    expect(useEditorStore.getState().addLayerArmed).toBe(true);

    // Pick first candidate for Layer 2 (even same-kind film OR effect) -> appends Layer 2!
    useEditorStore.getState().selectFilmFromDock('cinestill-800t');
    expect(useEditorStore.getState().recipe.layers.length).toBe(2);
    expect(useEditorStore.getState().recipe.layers[0].id).toBe(layer1Id);

    // Browsing other filters replaces ONLY Layer 2 while Layer 1 stays untouched!
    useEditorStore.getState().selectEffectFromDock('vhs');
    useEditorStore.getState().selectEffectFromDock('halftone');
    expect(useEditorStore.getState().recipe.layers.length).toBe(2);
    expect(useEditorStore.getState().recipe.layers[0].id).toBe(layer1Id);
    expect(useEditorStore.getState().recipe.layers[1].effectId).toBe('halftone');

    // Switching to Simples then Undoing MUST restore studioMode: 'layers' (never leave 2 layers in 'single'!)
    useEditorStore.getState().setStudioMode('single');
    expect(useEditorStore.getState().recipe.layers.length).toBe(1);
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().recipe.layers.length).toBe(2);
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
});
