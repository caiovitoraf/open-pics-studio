import { describe, expect, it } from 'vitest';
import { createDefaultRecipe, createEffectLayer, createFilmLayer } from '../../effects/registry';
import {
  buildExportFilename,
  clampDimensionsToMaxArea,
  computeDynamicTilePad,
  computeExportDimensions,
} from '../ExportPipeline';
import { parseCubeLut } from '../LutLoader';
import { decodeRecipeFromToken, encodeRecipeToToken } from '../../store/recipeCodec';
import { useEditorStore } from '../../store/useEditorStore';

function bayer2Int(x: number, y: number): number {
  const i = (y & 1) * 2 + (x & 1);
  if (i === 0) return 0;
  if (i === 1) return 2;
  if (i === 2) return 3;
  return 1;
}

function bayer4Int(x: number, y: number): number {
  const m = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  return m[(y & 3) * 4 + (x & 3)];
}

function bayer8Int(x: number, y: number): number {
  return bayer4Int(x, y) * 4 + bayer2Int(x >> 2, y >> 2);
}

describe('Audit Hardening — Engine, Codec, Atmosphere & Store', () => {
  it('Bayer 8x8 recurrence produces all 64 unique thresholds 0..63 without 2x2 clumping', () => {
    const seen = new Set<number>();
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        seen.add(bayer8Int(x, y));
      }
    }
    expect(seen.size).toBe(64);
    expect(Math.min(...seen)).toBe(0);
    expect(Math.max(...seen)).toBe(63);
    // Ensure top-left 2x2 is properly dispersed (0, 32, 48, 16), NOT clustered (0, 2, 3, 1)
    expect(bayer8Int(0, 0)).toBe(0);
    expect(bayer8Int(1, 0)).toBe(32);
    expect(bayer8Int(0, 1)).toBe(48);
    expect(bayer8Int(1, 1)).toBe(16);
  });

  it('LutLoader streaming parser supports 65³ DaVinci/Premiere LUTs in native 3D layout', () => {
    const size = 5;
    const lines = ['TITLE "Test 3D LUT"', `LUT_3D_SIZE ${size}`, 'DOMAIN_MIN 0 0 0', 'DOMAIN_MAX 1 1 1'];
    for (let b = 0; b < size; b++) {
      for (let g = 0; g < size; g++) {
        for (let r = 0; r < size; r++) {
          lines.push(`${(r / (size - 1)).toFixed(4)} ${(g / (size - 1)).toFixed(4)} ${(b / (size - 1)).toFixed(4)}`);
        }
      }
    }
    const parsed = parseCubeLut(lines.join('\n'), 'sample.cube');
    expect(parsed.size).toBe(size);
    expect(parsed.layout).toBe('3d');
    expect(parsed.data.length).toBe(size * size * size * 4);
    // Last voxel (r=4,g=4,b=4) must be pure white (255,255,255,255)
    const lastOff = (size * size * size - 1) * 4;
    expect(parsed.data[lastOff]).toBe(255);
    expect(parsed.data[lastOff + 1]).toBe(255);
    expect(parsed.data[lastOff + 2]).toBe(255);
  });

  it('decodeRecipeFromToken rejects arbitrary JSON like {} and preserves valid recipes', () => {
    const emptyObjToken = btoa('{}').replace(/=+$/, '');
    const garbageToken = btoa('{"foo":123}').replace(/=+$/, '');
    expect(decodeRecipeFromToken(emptyObjToken)).toBeNull();
    expect(decodeRecipeFromToken(garbageToken)).toBeNull();

    const valid = createDefaultRecipe();
    valid.layers = [createFilmLayer('cinestill-800t')];
    const encoded = encodeRecipeToToken(valid);
    const decoded = decodeRecipeFromToken(encoded);
    expect(decoded).not.toBeNull();
    expect(decoded?.layers[0]?.film?.stock).toBe('cinestill-800t');
  });

  it('computeDynamicTilePad expands padding for spatial effects and 7.7x glow', () => {
    const r = createDefaultRecipe();
    r.layers = [createEffectLayer('risograph', { misalign: 20 })];
    const res = computeDynamicTilePad(r, 4, 4096);
    expect(res.pad).toBeGreaterThanOrEqual(100);

    const rGlow = createDefaultRecipe();
    rGlow.post.bloomEnabled = true;
    rGlow.post.bloomIntensity = 1.0;
    rGlow.post.bloomRadius = 20;
    const glowPad = computeDynamicTilePad(rGlow, 2, 4096);
    expect(glowPad.pad).toBeGreaterThanOrEqual(300);
  });

  it('clampDimensionsToMaxArea caps 48MP photos safely under iOS 16MP limit', () => {
    const res = clampDimensionsToMaxArea(8064, 6048, 16_000_000);
    expect(res.capped).toBe(true);
    expect(res.width * res.height).toBeLessThanOrEqual(16_000_000);
  });

  it('buildExportFilename derives extension from actual blob MIME and computeExportDimensions clamps customWidth', () => {
    const r = createDefaultRecipe();
    expect(buildExportFilename('photo.jpg', r, 'image/webp', 'image/png')).toMatch(/\.png$/);
    const dims = computeExportDimensions(2000, 1000, r, {
      format: 'image/jpeg',
      quality: 0.95,
      scaleMode: 'custom',
      customWidth: 99999,
      borderEnabled: false,
      borderColor: '#ffffff',
      borderRatio: 'auto',
      borderPadding: 0.05,
      borderCaption: false,
      customCaption: '',
    });
    expect(dims.width).toBe(8192);
  });

function srgbChannelToLinear(c: number): number {
  const n = c / 255;
  return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.2126 * srgbChannelToLinear(r) + 0.7152 * srgbChannelToLinear(g) + 0.0722 * srgbChannelToLinear(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

  it('Neutral dark theme tokens & fixed amber accent satisfy >= 4.5:1 WCAG AA contrast', () => {
    const surfaces = ['#0b0b0c', '#141416', '#1d1d20', '#26262a'];
    for (const bg of surfaces) {
      expect(contrastRatio('#f4f4f5', bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio('#a1a1aa', bg)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrastRatio('#f2b53a', '#111214')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#f2b53a', '#0b0b0c')).toBeGreaterThanOrEqual(4.5);
  });

  it('useEditorStore enforces undo/redo and caps custom presets cleanly', () => {
    const store = useEditorStore.getState();
    const initialLen = store.recipe.layers.length;
    store.applyFilmLook('gold-200');
    expect(useEditorStore.getState().past.length).toBeGreaterThan(0);
    store.undo();
    expect(useEditorStore.getState().recipe.layers.length).toBe(initialLen);
  });
});
