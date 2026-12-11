import { describe, expect, it } from 'vitest';
import { BUILTIN_PRESETS } from '../../effects/presets';
import {
  createDefaultRecipe,
  createEffectLayer,
  getDefaultParamsForEffect,
  getEffectById,
  PICKABLE_EFFECTS,
} from '../../effects/registry';
import { decodeRecipeFromToken, encodeRecipeToToken, normalizeRecipe } from '../../store/recipeCodec';
import type { EffectId } from '../../types/editor';
import { computeDynamicTilePad } from '../ExportPipeline';
import {
  DIGITAL_RAIN_FRAG,
  HEAVY_BLUR_FRAG,
  LED_GRID_FRAG,
  SHAPE_FRAG,
  THRESHOLD_FRAG,
} from '../shaders/effectsDigital';

const NEW_EFFECTS: EffectId[] = ['threshold', 'heavy-blur', 'led-grid', 'digital-rain', 'shape'];

describe('Digital graphic effects (12/2026)', () => {
  it('are pickable, listed first and have complete defaults', () => {
    expect(PICKABLE_EFFECTS.slice(0, NEW_EFFECTS.length).map((e) => e.id)).toEqual(NEW_EFFECTS);
    for (const id of NEW_EFFECTS) {
      const def = getEffectById(id)!;
      expect(def.retired).toBeFalsy();
      const defaults = getDefaultParamsForEffect(id);
      for (const p of def.params) {
        expect(defaults[p.key]).toBeDefined();
        if (p.type === 'slider') {
          expect(p.defaultValue as number).toBeGreaterThanOrEqual(p.min!);
          expect(p.defaultValue as number).toBeLessThanOrEqual(p.max!);
        }
        if (p.type === 'select') {
          expect(p.options!.some((o) => o.value === p.defaultValue)).toBe(true);
        }
        // Plain words in sentence case: no ALL CAPS labels.
        expect(p.label[0]).toBe(p.label[0].toUpperCase());
        expect(p.label.slice(1)).toBe(p.label.slice(1).toLowerCase());
      }
    }
  });

  it('each shader declares every uniform the renderer sets', () => {
    const expected: [string, string[]][] = [
      [THRESHOLD_FRAG, ['u_level', 'u_edge', 'u_softness', 'u_dotSize', 'u_grit', 'u_simplify', 'u_darkColor', 'u_lightColor', 'u_shadowsOnly', 'u_invert']],
      [HEAVY_BLUR_FRAG, ['u_blurTex', 'u_glow', 'u_vivid']],
      [LED_GRID_FRAG, ['u_pixelSize', 'u_shape', 'u_gap', 'u_darkness', 'u_glow', 'u_boost']],
      [DIGITAL_RAIN_FRAG, ['u_cellSize', 'u_tone', 'u_rain', 'u_gap', 'u_seed']],
      [SHAPE_FRAG, ['u_shape', 'u_color', 'u_center', 'u_size', 'u_angle']],
    ];
    for (const [src, uniforms] of expected) {
      for (const u of uniforms) expect(src).toMatch(new RegExp(`uniform \\w+ ${u};`));
      expect(src).toContain('finishEffect(');
    }
  });

  it('Limiar dither uses an 8x8 Bayer matrix with all 64 levels (same formula as the shader)', () => {
    const level2 = (x: number, y: number) => x * 2 + y * 3 - 4 * x * y;
    const values = new Set<number>();
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const va = level2(x % 2, y % 2);
        const vb = level2(Math.floor(x / 2) % 2, Math.floor(y / 2) % 2);
        const vc = level2(Math.floor(x / 4) % 2, Math.floor(y / 4) % 2);
        values.add(va * 16 + vb * 4 + vc);
      }
    }
    expect([...values].sort((a, b) => a - b)).toEqual(Array.from({ length: 64 }, (_, i) => i));
  });

  it('survive share links and session restore with their own settings', () => {
    const recipe = {
      ...createDefaultRecipe(),
      layers: [
        createEffectLayer('threshold', { edge: 'rough', colors: 'custom', darkColor: '#112233', level: 0.37 }),
        createEffectLayer('heavy-blur', { direction: 'vertical', radius: 120 }),
        createEffectLayer('shape', { shape: 'circle', color: '#00ff00', centerX: 0.2 }),
      ],
    };
    const decoded = decodeRecipeFromToken(encodeRecipeToToken(recipe))!;
    expect(decoded.layers.map((l) => l.effectId)).toEqual(['threshold', 'heavy-blur', 'shape']);
    expect(decoded.layers[0].effectParams).toMatchObject({ edge: 'rough', colors: 'custom', darkColor: '#112233', level: 0.37 });
    expect(decoded.layers[1].effectParams).toMatchObject({ direction: 'vertical', radius: 120 });
    expect(decoded.layers[2].effectParams).toMatchObject({ shape: 'circle', color: '#00ff00', centerX: 0.2 });

    const restored = normalizeRecipe(JSON.parse(JSON.stringify(recipe)));
    expect(restored.layers[1].effectParams?.radius).toBe(120);
  });

  it('a big blur gets a wider tile margin on export, so tiles join without seams', () => {
    const base = createDefaultRecipe();
    const small = computeDynamicTilePad(
      { ...base, layers: [createEffectLayer('heavy-blur', { radius: 10 })] },
      6,
      16384
    );
    const big = computeDynamicTilePad(
      { ...base, layers: [createEffectLayer('heavy-blur', { radius: 160 })] },
      6,
      16384
    );
    expect(big.pad).toBeGreaterThan(small.pad);
    // 3 sigma of the blur (sigma = radius * resScale / 2) must fit in the margin.
    expect(big.pad).toBeGreaterThanOrEqual(160 * 6 * 0.5 * 3);
  });

  it('the new Prontos only use known effects and parameters', () => {
    const ids = ['stencil', 'cut-shadows', 'cream-dither', 'green-screen', 'purple-pixels', 'blue-streaks', 'neon-blur', 'led-block'];
    for (const id of ids) {
      const preset = BUILTIN_PRESETS.find((p) => p.id === id)!;
      expect(preset).toBeDefined();
      for (const layer of preset.recipe.layers) {
        const def = getEffectById(layer.effectId!)!;
        expect(def).toBeDefined();
        for (const key of Object.keys(layer.effectParams ?? {})) {
          expect(def.params.some((p) => p.key === key)).toBe(true);
        }
      }
    }
  });
});
